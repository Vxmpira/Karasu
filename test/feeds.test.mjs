import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startFeeds, day } from "../server/feeds.mjs";
import { boot, account } from "./helpers.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "karasu-feeds-"));
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
/** A stand-in for the four services, answering in each one's real shape. */
function fake(calls = []) {
  return async (url, opts = {}) => {
    calls.push(url);
    if (url.includes("publicreporting.cftc.gov")) return json([
      { cftc_contract_market_code: "067651", market_and_exchange_names: "WTI-PHYSICAL - NEW YORK MERCANTILE EXCHANGE", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "250000", m_money_positions_short_all: "70000", open_interest_all: "1900000" },
      { cftc_contract_market_code: "054642", market_and_exchange_names: "BUTTER (CASH SETTLED) - CHICAGO MERCANTILE EXCHANGE", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "5", m_money_positions_short_all: "9", open_interest_all: "100" },
      { cftc_contract_market_code: "067651", report_date_as_yyyy_mm_dd: "2026-11-17T00:00:00.000", m_money_positions_long_all: "240000", m_money_positions_short_all: "72000", open_interest_all: "1880000" },
      { cftc_contract_market_code: "057642", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "90000", m_money_positions_short_all: "110000", open_interest_all: "350000" }]);
    if (url.includes("api.usaspending.gov")) { const k = JSON.parse(opts.body).keyword; return json({ results: k === "LOCKHEED MARTIN" ? [{ name: "LOCKHEED MARTIN AERONAUTICS", recipient_level: "C", amount: 2e10 }, { name: "LOCKHEED MARTIN CORPORATION", recipient_level: "P", amount: 5.12e10 }] : k === "PALANTIR" ? [{ name: "PALANTIR USG, INC.", recipient_level: "R", amount: 9.5e8 }] : k === "BWX TECHNOLOGIES" ? [{ name: "BWX TECHNOLOGIES, INC.", recipient_level: "P", amount: 1.44e8 }] : k === "BWXT" ? [{ name: "BWXT NUCLEAR OPERATIONS GROUP, INC.", recipient_level: "C", amount: 2.3e9 }, { name: "BWXT ZERO", recipient_level: "C", amount: 0 }] : [] }); }
    if (url.includes("api.eia.gov")) { if (!url.includes("api_key=eia-secret-key")) return json({ error: "bad key" }, 403); return json({ response: { data: url.includes("WPULEUS3") ? [{ period: "2026-11-20", value: "92.3" }, { period: "2026-11-13", value: 91.1 }] : [{ period: "2026-11-13", value: 424100 }, { period: "2026-11-20", value: "421000" }] } }); }
    if (url.includes("api.stlouisfed.org")) { const cpi = url.includes("CPIAUCSL"); return json({ observations: cpi ? Array.from({ length: 14 }, (_, i) => ({ date: `2026-${String(10 - (i % 10)).padStart(2, "0")}-01`, value: String(330 - i * 0.8) })) : [{ date: "2026-11-27", value: "." }, { date: "2026-11-26", value: "4.21" }, { date: "2026-11-25", value: "4.25" }] }); }
    return json({}, 404);
  };
}

test("dates read as calendar days", () => { assert.equal(day("2026-11-21"), "Nov 21st, 2026"); assert.equal(day("2026-11-02T00:00:00.000"), "Nov 2nd, 2026"); assert.equal(day("2026-11-13"), "Nov 13th, 2026"); });

test("keyless feeds run, keyed feeds wait for their key, and readings are plain facts", async () => {
  const dir = tmp(), calls = [];
  const f = startFeeds({ env: {}, dataDir: dir, fetchFn: fake(calls), auto: false, pause: async () => {} });
  assert.deepEqual(f.status().map((s) => [s.id, s.on]), [["cftc", true], ["usaspending", true], ["eia", false], ["fred", false]]);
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
  const keys = (await adm.get("/api/admin/keys")).json; assert.deepEqual(keys.feeds.map((f) => f.id), ["cftc", "usaspending", "eia", "fred"]);
  assert.ok(keys.keys.find((k) => k.id === "eia").signup.startsWith("https://www.eia.gov/"));
  assert.equal((await c.get("/api/feeds")).json.sources[0].id, "cftc");
  s.close();
});
