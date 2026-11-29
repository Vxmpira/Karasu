import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startFeeds, day } from "../server/feeds.mjs";
import { boot, account } from "./helpers.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "karasu-feeds-"));
import { json, fake, NOW } from "./fake-sources.mjs";

test("dates read as calendar days", () => { assert.equal(day("2026-11-21"), "Nov 21st, 2026"); assert.equal(day("2026-11-02T00:00:00.000"), "Nov 2nd, 2026"); assert.equal(day("2026-11-13"), "Nov 13th, 2026"); });

test("keyless feeds run, keyed feeds wait for their key, and readings are plain facts", async () => {
  const dir = tmp(), calls = [];
  const f = startFeeds({ env: {}, dataDir: dir, fetchFn: fake(calls), auto: false, pause: async () => {} });
  assert.deepEqual(f.status().map((s) => [s.id, s.on]), [["cftc", true], ["usaspending", true], ["nyfed", true], ["treasury", true], ["bls", true], ["eia", false], ["nass", false], ["fred", false]]);
  assert.equal((await f.run("eia")).tried, null); assert.equal(calls.length, 0);
  const c = await f.run("cftc"); assert.equal(c.ok, true); assert.equal(c.readings, 2); assert.match(c.note, /Natural gas/);
  assert.match(c.note, /Lean hogs \(code 054642 is "BUTTER/, "a code that points at another market is left out and named");
  const u = await f.run("usaspending"); assert.equal(u.ok, true); assert.equal(u.readings, 3);
  const pub = f.public(); assert.deepEqual(pub.map((s) => s.id), ["cftc", "usaspending"]);
  const wti = pub[0].readings[0]; assert.deepEqual([wti.sym, wti.text, wti.change, wti.period, wti.desk], ["/CL", "180,000 contracts net long", "up 12,000 on the week", "Week to Nov 24th, 2026", "energy"]);
  assert.equal(pub[0].readings[1].text, "20,000 contracts net short");
  const lmt = pub[1].readings[0]; assert.deepEqual([lmt.sym, lmt.text], ["LMT", "$51.2B"]); assert.match(lmt.note, /LOCKHEED MARTIN CORPORATION, with its subsidiaries/); assert.match(pub[1].caveat, /90 days late/);
  const bw = pub[1].readings[1]; assert.deepEqual([bw.sym, bw.text], ["BWXT", "$2.30B"]); assert.match(bw.note, /BWXT NUCLEAR OPERATIONS GROUP, INC\., one company record/);
  assert.equal(pub[1].readings[2].text, "$950M");
  assert.match(wti.note, /^WTI-PHYSICAL - NEW YORK MERCANTILE EXCHANGE\. Managed money: 250,000 long/);
  // saved, and read back by the next start
  assert.equal(startFeeds({ env: {}, dataDir: dir, fetchFn: fake(), auto: false }).public().length, 2);
});

test("a key turns its feed on, and the key never reaches an error message or the saved file", async () => {
  const dir = tmp();
  const good = startFeeds({ env: { EIA_API_KEY: "eia-secret-key", FRED_API_KEY: "fred-secret-key" }, dataDir: dir, fetchFn: fake(), auto: false, pause: async () => {} });
  const e = await good.run("eia"); assert.equal(e.ok, true); assert.equal(e.readings, 6);
  const r = good.public().find((s) => s.id === "eia").readings;
  assert.deepEqual([r[0].text, r[0].change, r[0].period], ["421.0M barrels", "down 3.1M on the week", "Week to Nov 20th, 2026"]);
  assert.deepEqual([r[3].text, r[3].change], ["92.3%", "up 1.2 points on the week"]);
  const fr = await good.run("fred"); assert.equal(fr.ok, true);
  const fredPub = good.public().find((s) => s.id === "fred"); assert.match(fredPub.notice, /not endorsed or certified by the Federal Reserve Bank of St\. Louis/); assert.ok(fredPub.terms.startsWith("https://fred.stlouisfed.org/"));
  assert.equal(good.public().find((s) => s.id === "eia").notice, undefined);
  const m = fredPub.readings; assert.deepEqual([m[2].label, m[2].text, m[2].change, m[2].period], ["10-year Treasury yield", "4.21%", "down 0.04 points on the day", "Nov 26th, 2026"]);
  assert.match(m[5].text, /^\d\.\d%$/);
  const bad = startFeeds({ env: { EIA_API_KEY: "wrong-eia-key-123" }, dataDir: dir, fetchFn: async (url) => { throw new Error("connect failed for " + url); }, auto: false, pause: async () => {} });
  const fail = await bad.run("eia"); assert.equal(fail.ok, false); assert.match(fail.error, /\[key\]/); assert.equal(fail.error.includes("wrong-eia-key-123"), false);
  assert.equal(fail.readings, 6, "the last good readings are kept when a run fails");
  assert.equal(fs.readFileSync(path.join(dir, "feeds.json"), "utf8").includes("wrong-eia-key-123"), false);
});

test("the terminal gets readings only when signed in, and the owner can run a feed from admin", async () => {
  const s = await boot({ ADMIN_TOKEN: "owner-secret-for-tests" }, { feedOptions: { auto: false, fetchFn: fake(), pause: async () => {} } });
  assert.equal((await s.client().get("/api/feeds")).status, 401);
  const c = s.client(); await c.post("/api/auth/signup", account());
  assert.deepEqual((await c.get("/api/feeds")).json, { sources: [] });
  const adm = s.client(); assert.equal((await adm.post("/api/admin/feeds/cftc/run", {})).status, 401);
  await adm.post("/api/admin/login", { token: "owner-secret-for-tests" });
  const ran = await adm.post("/api/admin/feeds/cftc/run", {}); assert.equal(ran.json.feed.ok, true);
  assert.equal((await adm.post("/api/admin/feeds/nope/run", {})).status, 404);
  const keys = (await adm.get("/api/admin/keys")).json; assert.deepEqual(keys.feeds.map((f) => f.id), ["cftc", "usaspending", "nyfed", "treasury", "bls", "eia", "nass", "fred"]);
  assert.ok(keys.keys.find((k) => k.id === "eia").signup.startsWith("https://www.eia.gov/"));
  assert.equal((await c.get("/api/feeds")).json.sources[0].id, "cftc");
  s.close();
});

test("the Fed and Treasury feeds read rates, the curve and the debt with no key", async () => {
  const f = startFeeds({ env: {}, dataDir: tmp(), fetchFn: fake(), auto: false, pause: async () => {}, today: NOW });
  const n = await f.run("nyfed"); assert.equal(n.ok, true);
  const ny = f.public().find((s) => s.id === "nyfed").readings;
  assert.deepEqual([ny[0].label, ny[0].text, ny[0].change, ny[0].period, ny[0].desk], ["Fed funds rate, effective", "3.88%", "up 0.05 points on the day", "Nov 27th, 2026", "macro"]);
  assert.equal(ny[0].note, "Fed target range 3.75% to 4.00%. Volume $98B."); assert.deepEqual([ny[1].text, ny[1].change], ["3.91%", ""]);
  const t = await f.run("treasury"); assert.equal(t.ok, true); assert.equal(t.readings, 6);
  const tr = f.public().find((s) => s.id === "treasury").readings;
  assert.deepEqual([tr[2].label, tr[2].text, tr[2].change, tr[2].period], ["10-year Treasury yield", "4.21%", "down 0.04 points on the day", "Nov 27th, 2026"]);
  assert.deepEqual([tr[4].label, tr[4].text, tr[4].change], ["10-year yield minus 2-year", "0.61 points", "down 0.02 points on the day"]);
  assert.deepEqual([tr[5].text, tr[5].change, tr[5].period], ["$39.41T", "up 11.5B on the day", "Nov 26th, 2026"]);
});

test("the BLS feed works with no key, uses the key when there is one, and skips a month that was never published", async () => {
  const calls = [], seen = async (url, opts) => { calls.push([url, JSON.parse(opts.body)]); return fake()(url, opts); };
  const f = startFeeds({ env: {}, dataDir: tmp(), fetchFn: seen, auto: false, pause: async () => {}, today: NOW });
  const b = await f.run("bls"); assert.equal(b.ok, true); assert.deepEqual([b.env, b.opt, b.optSet, b.on], ["", "BLS_API_KEY", false, true]);
  assert.match(calls[0][0], /\/v1\//); assert.equal(calls[0][1].registrationkey, undefined); assert.deepEqual([calls[0][1].startyear, calls[0][1].endyear], ["2024", "2026"]);
  const r = f.public().find((s) => s.id === "bls").readings;
  assert.deepEqual([r[0].text, r[0].change, r[0].period], ["4.4%", "up 0.1 points on the month", "October 2026"]);
  assert.deepEqual([r[1].label, r[1].text, r[1].change, r[1].note], ["US jobs added in the month", "+119,000", "after -50,000 the month before", "Total nonfarm payrolls 160.1M."]);
  assert.deepEqual([r[2].label, r[2].text], ["US core inflation, year on year", "3.0%"]);
  assert.match(b.note, /US inflation, year on year \(no figure for October 2025\)/); assert.match(b.note, /US hourly pay/);
  const k = startFeeds({ env: { BLS_API_KEY: "bls-secret-key-1" }, dataDir: tmp(), fetchFn: seen, auto: false, pause: async () => {}, today: NOW });
  const kb = await k.run("bls"); assert.equal(kb.optSet, true); assert.match(calls[1][0], /\/v2\//); assert.equal(calls[1][1].registrationkey, "bls-secret-key-1");
});

test("the cattle on feed readings come from the large-feedlot rows, with the year-earlier comparison", async () => {
  const f = startFeeds({ env: { NASS_API_KEY: "nass-secret-key" }, dataDir: tmp(), fetchFn: fake(), auto: false, pause: async () => {}, today: NOW });
  const n = await f.run("nass"); assert.equal(n.ok, true); assert.match(n.note, /Fed cattle sold/);
  const r = f.public().find((s) => s.id === "nass").readings;
  assert.deepEqual([r[0].label, r[0].text, r[0].change, r[0].period, r[0].sym, r[0].desk], ["US cattle on feed", "11.59M head", "down 1.0% on a year earlier", "Nov 1st, 2026", "/LE", "livestock"]);
  assert.deepEqual([r[1].text, r[1].change, r[1].period, r[1].sym], ["1.95M head", "down 4.4% on a year earlier", "Oct 2026", "/GF"]);
  assert.deepEqual(r.slice(2).map((x) => [x.label, x.text, x.change]), [["Cattle on feed in Texas", "2.70M head", ""], ["Cattle on feed in Nebraska", "2.57M head", "down 2.7% on a year earlier"]]);
  const empty = startFeeds({ env: { NASS_API_KEY: "nass-secret-key" }, dataDir: tmp(), fetchFn: async () => json({ data: [{ short_desc: "CATTLE, ON FEED - SOMETHING ELSE", year: 2026, reference_period_desc: "OCT", Value: "5" }] }), auto: false, pause: async () => {}, today: NOW });
  const bad = await empty.run("nass"); assert.equal(bad.ok, false); assert.match(bad.error, /Items seen: CATTLE, ON FEED - SOMETHING ELSE/);
});
