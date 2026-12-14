import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startFeeds, day } from "../server/feeds.mjs";
import { boot, account, wait } from "./helpers.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "karasu-feeds-"));
import { json, fake, NOW } from "./fake-sources.mjs";

test("dates read as calendar days", () => { assert.equal(day("2026-11-21"), "Nov 21st, 2026"); assert.equal(day("2026-11-02T00:00:00.000"), "Nov 2nd, 2026"); assert.equal(day("2026-11-13"), "Nov 13th, 2026"); });

test("keyless feeds run, keyed feeds wait for their key, and readings are plain facts", async () => {
  const dir = tmp(), calls = [];
  const f = startFeeds({ env: {}, dataDir: dir, fetchFn: fake(calls), auto: false, pause: async () => {} });
  assert.deepEqual(f.status().map((s) => [s.id, s.on]), [["cftc", true], ["usaspending", true], ["nyfed", true], ["treasury", true], ["bls", true], ["eia", false], ["nass", false], ["korvus", false], ["fred", false], ["worldbank", true], ["census", false], ["usgs", true], ["nws", true], ["grid", false], ["bis", true], ["fda", true], ["ofac", true], ["firms", false], ["comtrade", false], ["patents", false]]);
  assert.equal((await f.run("eia")).tried, null); assert.equal(calls.length, 0);
  const c = await f.run("cftc"); assert.equal(c.ok, true); assert.equal(c.readings, 4); assert.match(c.note, /Natural gas/);
  const funds = f.public()[0].readings; assert.deepEqual(funds.map((r) => [r.key, r.desk, r.sym]), [["cot/CL", "energy", "/CL"], ["cot/LE", "livestock", "/LE"], ["cot/GC", "metals", undefined], ["cot/ZC", "crops", undefined]], "metals and crops carry a desk and no futures page");
  assert.deepEqual([funds[2].label, funds[2].text, funds[3].text], ["Funds in gold futures", "180,000 contracts net long", "110,000 contracts net short"]);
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
  const m = fredPub.readings; assert.deepEqual(m.map((r) => [r.key, r.text, r.change, r.period, r.desk]), [["DTWEXBGS", "121.84", "up 0.34 on the day", "Nov 20th, 2026", "macro"], ["WALCL", "$6.61T", "up $12B on the week", "Week to Nov 25th, 2026", "macro"],
    ["TSIFRGHT", "138.2", "up 0.5% on the month", "Sep 2026", "goods"], ["RAILFRTCARLOADSD11", "1.01M", "up 1.0% on the month", "Sep 2026", "goods"], ["RAILFRTINTERMODALD11", "1.15M", "down 1.3% on the month", "Sep 2026", "goods"]], "the dollar, the Fed's balance sheet and the monthly freight figures");
  assert.match(good.status().find((x) => x.id === "fred").note, /Truck tonnage, index \(last published Jan 2025\)/, "a series that stopped being published is left out and named, not shown as current");
  assert.deepEqual([m[0].label, m[0].text, m[0].change, m[0].period], ["US dollar, broad index", "121.84", "up 0.34 on the day", "Nov 20th, 2026"]);
  const bad = startFeeds({ env: { EIA_API_KEY: "wrong-eia-key-123" }, dataDir: dir, fetchFn: async (url) => { throw new Error("connect failed for " + url); }, auto: false, pause: async () => {} });
  const fail = await bad.run("eia"); assert.equal(fail.ok, false); assert.match(fail.error, /\[key\]/); assert.equal(fail.error.includes("wrong-eia-key-123"), false);
  assert.equal(fail.readings, 6, "the last good readings are kept when a run fails");
  assert.equal(fs.readFileSync(path.join(dir, "feeds.json"), "utf8").includes("wrong-eia-key-123"), false);
});

test("the terminal gets readings only when signed in, and the owner can run a feed from admin", async () => {
  const s = await boot({ ADMIN_TOKEN: "owner-secret-for-tests" }, { feedOptions: { auto: false, fetchFn: fake(), pause: async () => {} } });
  assert.equal((await s.client().get("/api/feeds")).status, 401);
  const c = s.client(); await c.post("/api/auth/signup", account());
  assert.deepEqual((await c.get("/api/feeds")).json, { sources: [], extras: [] });
  const adm = s.client(); assert.equal((await adm.post("/api/admin/feeds/cftc/run", {})).status, 401);
  await adm.post("/api/admin/login", { token: "owner-secret-for-tests" });
  const ran = await adm.post("/api/admin/feeds/cftc/run", {}); assert.equal(ran.json.feed.ok, true);
  assert.equal((await adm.post("/api/admin/feeds/nope/run", {})).status, 404);
  const keys = (await adm.get("/api/admin/keys")).json; assert.deepEqual(keys.feeds.map((f) => f.id), ["cftc", "usaspending", "nyfed", "treasury", "bls", "eia", "nass", "korvus", "fred", "worldbank", "census", "usgs", "nws", "grid", "bis", "fda", "ofac", "firms", "comtrade", "patents"]);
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
  assert.deepEqual([r[2].label, r[2].text, r[2].period], ["US inflation, year on year", "2.8%", "September 2026"]);
  assert.match(r[2].note, /October 2026 cannot be compared: no figure was published for October 2025/);
  assert.deepEqual([r[3].label, r[3].text, r[3].period, r[3].note], ["US core inflation, year on year", "3.0%", "October 2026", ""]);
  assert.match(b.note, /US hourly pay/);
  const k = startFeeds({ env: { BLS_API_KEY: "bls-secret-key-1" }, dataDir: tmp(), fetchFn: seen, auto: false, pause: async () => {}, today: NOW });
  const kb = await k.run("bls"); assert.equal(kb.optSet, true); const keyed = calls.filter((c) => /\/v2\//.test(c[0])); assert.equal(keyed.length, 6, "with a key: the national series, the states' unemployment in two requests, then openings and layoffs by state in three");
  assert.equal(keyed[0][1].registrationkey, "bls-secret-key-1"); assert.deepEqual(keyed.slice(1).map((c) => c[1].seriesid.length), [50, 1, 50, 50, 2]);
  const tx = k.series().detail.stateJobs.by.TX; assert.deepEqual([tx.open, tx.cut], [{ n: 610000, month: "September 2026", was: 600000 }, { n: 140000, month: "September 2026", was: 150000 }], "job openings and layoffs by state, in people");
  assert.equal(calls.filter((c) => /\/v1\//.test(c[0])).length, 4, "with no key the state openings are not asked for: BLS allows 25 requests a day");
});

test("the cattle on feed readings come from the large-feedlot rows, with the year-earlier comparison", async () => {
  const f = startFeeds({ env: { NASS_API_KEY: "nass-secret-key" }, dataDir: tmp(), fetchFn: fake(), auto: false, pause: async () => {}, today: NOW });
  const n = await f.run("nass"); assert.equal(n.ok, true); assert.match(n.note, /Fed cattle sold/);
  const r = f.public().find((s) => s.id === "nass").readings;
  assert.deepEqual([r[0].label, r[0].text, r[0].change, r[0].period, r[0].sym, r[0].desk], ["US cattle on feed", "11.59M head", "down 1.0% on a year earlier", "Nov 1st, 2026", "/LE", "livestock"]);
  assert.deepEqual([r[1].text, r[1].change, r[1].period, r[1].sym], ["1.95M head", "down 4.4% on a year earlier", "Oct 2026", "/GF"]);
  assert.deepEqual(r.slice(2).map((x) => [x.label, x.text, x.change]), [["Cattle on feed in Texas", "2.70M head", ""], ["Cattle on feed in Nebraska", "2.57M head", "down 2.7% on a year earlier"]]);
  // when the first way of asking is turned down, the next one is tried, and the state counts are asked the same way
  const calls = [], like = startFeeds({ env: { NASS_API_KEY: "nass-like-key" }, dataDir: tmp(), fetchFn: fake(calls), auto: false, pause: async () => {}, today: NOW });
  assert.equal((await like.run("nass")).ok, true); assert.equal(like.public().find((s) => s.id === "nass").readings[0].text, "11.59M head");
  assert.deepEqual(calls.map((u) => (/prodn_practice_desc|short_desc__LIKE|class_desc/.exec(u) || [""])[0]), ["prodn_practice_desc", "short_desc__LIKE", "short_desc__LIKE"]);
  const empty = startFeeds({ env: { NASS_API_KEY: "nass-secret-key" }, dataDir: tmp(), fetchFn: async () => json({ data: [{ short_desc: "CATTLE, ON FEED - SOMETHING ELSE", year: 2026, reference_period_desc: "OCT", Value: "5" }] }), auto: false, pause: async () => {}, today: NOW });
  const bad = await empty.run("nass"); assert.equal(bad.ok, false); assert.match(bad.error, /Items seen: CATTLE, ON FEED - SOMETHING ELSE/);
});

const KV = { KORVUS_URL: "https://korvus.test", KORVUS_KEY: "karasu-shared-key-000" };

test("without its key the Korvus feed reads the delayed board for everyone and refuses anything live", async () => {
  const off = startFeeds({ env: {}, dataDir: tmp(), fetchFn: fake(), auto: false });
  assert.equal(off.status().find((s) => s.id === "korvus").on, false);
  const f = startFeeds({ env: { KORVUS_URL: "https://korvus.test/" }, dataDir: tmp(), fetchFn: fake(), auto: false, pause: async () => {}, today: NOW });
  const k = await f.run("korvus"); assert.equal(k.ok, true); assert.equal(k.readings, 3);
  assert.match(k.note, /^Delayed board only: KORVUS_KEY adds live prices for paid accounts\. No price for: .*Gold futures/);
  assert.deepEqual([k.key2, k.key2Set, Math.round(k.everyHours * 3600)], ["KORVUS_KEY", false, 60]);
  const pub = f.public()[0], r = pub.readings; assert.deepEqual([pub.id, pub.tier, f.public({ paid: true })[0].tier], ["korvus", "delayed", "delayed"]);
  assert.deepEqual([r[0].label, r[0].text, r[0].change, r[0].desk, r[0].sym], ["S&P 500 futures", "6,890.25", "up 0.42% on the day", "macro", "/ES"]);
  assert.deepEqual([r[1].label, r[1].text, r[1].change, r[1].desk, r[1].sym], ["WTI crude futures", "61.18", "down 1.20% on the day", "energy", "/CL"]);
  assert.deepEqual([r[2].text, r[2].change], ["1.0846", "unchanged on the day"]);
  assert.match(r[0].period, /^15 min delayed, Nov 2\dth, 2026, \d{1,2}:\d\d [AP]M ET$/); assert.match(r[0].note, /^Delayed 15 minutes\. Day range 6,850\.00 to 6,901\.50\.$/);
  assert.match(pub.caveat, /15 minutes behind the market\. Scored news/, "with no live board nobody is promised one"); assert.deepEqual(pub.more, ["https://korvus.industries", "Open Korvus"]);
  const live = startFeeds({ env: { KORVUS_URL: "https://korvus.test/?live=1&x=" }, dataDir: tmp(), fetchFn: fake(), auto: false });
  const bad = await live.run("korvus"); assert.equal(bad.ok, false); assert.match(bad.error, /did not mark these prices as delayed/); assert.equal(live.public({ paid: true }).length, 0);
  const http = startFeeds({ env: { KORVUS_URL: "http://korvus.test" }, dataDir: tmp(), fetchFn: fake(), auto: false });
  assert.match((await http.run("korvus")).error, /must start with https/);
});

test("with its key, paid accounts get the live board and free accounts the delayed one", async () => {
  const calls = [], dir = tmp(), f = startFeeds({ env: KV, dataDir: dir, fetchFn: fake(calls), auto: false, pause: async () => {}, today: NOW });
  const k = await f.run("korvus"); assert.equal(k.ok, true); assert.equal(calls.at(-1), "https://korvus.test/api/feed/tape");
  assert.deepEqual([k.readings, k.key2Set, Math.round(k.everyHours * 3600)], [8, true, 3]); assert.match(k.note, /^No live price for: .*Gold futures.*\. No delayed price for: Nasdaq 100 futures/);
  const paid = f.public({ paid: true })[0], free = f.public()[0];
  assert.deepEqual([paid.tier, free.tier], ["live", "delayed"]);
  assert.deepEqual(paid.readings.map((r) => [r.key, r.text]), [["kvMES", "6,891.00"], ["kvMNQ", "25,110.50"], ["kvCL", "61.31"], ["kv6E", "1.0846"], ["kvBZ", "65.02"], ["kvNG", "4.523"], ["kvLE", "228.450"], ["kvZC", "450.25"]]);
  assert.deepEqual([paid.readings[0].change, paid.readings[0].period, paid.readings[0].note], ["up 0.43% on the day", "Live, 9:15:04 AM ET", "Day range 6,850.00 to 6,901.50."]);
  // each contract is judged by its own last trade: crude 30 seconds ago is live, Brent 7 minutes ago and cattle since yesterday are not
  const when = Object.fromEntries(paid.readings.map((r) => [r.key, r.period]));
  assert.deepEqual([when.kvCL, when.kvNG, when.kvBZ, when.kvLE], ["Live, 9:14:35 AM ET", "Live, 9:15:03 AM ET", "Last trade Nov 28th, 2026, 9:08 AM ET", "Market closed. Last trade Nov 27th, 2026, 2:10 PM ET"]);
  assert.equal(when.kv6E, "Live, 9:15:04 AM ET", "a contract sent with no time of its own falls back to the feed's");
  assert.deepEqual(paid.readings.filter((r) => r.sym).map((r) => [r.sym, r.desk]), [["/ES", "macro"], ["/NQ", "macro"], ["/CL", "energy"], ["/BZ", "energy"], ["/NG", "energy"], ["/LE", "livestock"]]);
  assert.deepEqual(free.readings.map((r) => [r.key, r.text]), [["kvMES", "6,885.00"], ["kvCL", "61.18"], ["kvNG", "4.490"]]);
  assert.match(free.readings[0].period, /^15 min delayed, /); assert.match(free.readings[0].note, /^Delayed 15 minutes\./);
  for (const livePrice of ["6,891.00", "25,110.50", "61.31", "4.523", "65.02", "228.450"]) assert.equal(JSON.stringify(free).includes(livePrice), false, "a free account is never sent a live price");
  assert.match(paid.caveat, /refreshed every few seconds/); assert.match(free.caveat, /The paid plan shows them live/);
  assert.deepEqual([f.public({ only: "korvus" }).length, f.public({ only: "nyfed" }).length], [1, 0]);
  await f.run("korvus"); assert.equal(f.public({ paid: true })[0].readings[0].text, "6,891.25", "the next answer replaces the board");
  await f.run("nyfed"); const saved = fs.readFileSync(path.join(dir, "feeds.json"), "utf8");
  assert.equal(saved.includes("nyfed"), true); assert.equal(saved.includes("korvus") || saved.includes("6,891"), false, "prices are never written to disk");
  const again = startFeeds({ env: KV, dataDir: dir, fetchFn: fake(), auto: false }); assert.equal(again.public({ paid: true }).some((s) => s.id === "korvus"), false, "and never restored from it");
});

test("a closed market is labeled, a bad key is reported without it, and a board that stops answering is hidden", async () => {
  const shut = startFeeds({ env: { ...KV, KORVUS_URL: "https://closed.korvus.test" }, dataDir: tmp(), fetchFn: fake(), auto: false }); await shut.run("korvus");
  assert.equal(shut.public({ paid: true })[0].readings[0].period, "Market closed. Last trade Nov 26th, 2026, 3:15 PM ET");
  const older = startFeeds({ env: { ...KV, KORVUS_URL: "https://old-closed.korvus.test" }, dataDir: tmp(), fetchFn: fake(), auto: false }); const ol = await older.run("korvus");
  assert.deepEqual([ol.readings, older.public({ paid: true })[0].readings[0].period], [4, "Market closed, last price"], "a Korvus without the new contracts or times still works");
  const bare = startFeeds({ env: { ...KV, KORVUS_URL: "https://empty-closed.korvus.test" }, dataDir: tmp(), fetchFn: fake(), auto: false }); const br = await bare.run("korvus");
  assert.deepEqual([br.ok, br.readings, br.error], [true, 0, ""], "a closed market with nothing on the board is not a failure"); assert.match(br.note, /market is closed/);
  assert.deepEqual([bare.public({ paid: true }).length, bare.public().length], [0, 0]);
  const blank = startFeeds({ env: { ...KV, KORVUS_URL: "https://empty.korvus.test" }, dataDir: tmp(), fetchFn: fake(), auto: false });
  assert.match((await blank.run("korvus")).error, /no futures prices yet/, "an open market with nothing on the board is");
  const wrong = startFeeds({ env: { ...KV, KORVUS_KEY: "not-the-shared-key-999" }, dataDir: tmp(), fetchFn: fake(), auto: false });
  const bad = await wrong.run("korvus"); assert.equal(bad.ok, false); assert.match(bad.error, /korvus\.test answered 403/); assert.equal(bad.error.includes("not-the-shared-key-999"), false); assert.equal(wrong.public({ paid: true }).length, 0);
  // a contract that has not traded this session comes over as its last settlement, marked closed on both boards
  const carry = startFeeds({ env: { ...KV, KORVUS_URL: "https://carry.korvus.test" }, dataDir: tmp(), fetchFn: fake(), auto: false }); assert.equal((await carry.run("korvus")).ok, true);
  for (const paid of [true, false]) {
    const rs = carry.public({ paid })[0].readings, gf = rs.find((r) => r.key === "kvGF"), he = rs.find((r) => r.key === "kvHE");
    assert.deepEqual([gf.text, gf.change, gf.period, gf.closed, gf.sym], ["328.925", "", "Market closed. Settled Nov 27th, 2026", true, "/GF"]);
    assert.deepEqual([he.text, he.period, he.closed], ["57.375", "Market closed. Last settlement", true]); assert.match(gf.note, /last settlement, not a live one/);
  }
  const lv = carry.public({ paid: true })[0].readings, by = (k) => lv.find((r) => r.key === k);
  assert.deepEqual([by("kvMES").closed, by("kvBZ").closed, by("kvBZ").period.startsWith("Last trade"), by("kvLE").closed], [undefined, undefined, true, true], "trading or merely quiet is not closed; nineteen hours without a trade is");
  const fresh = startFeeds({ env: { ...KV, KORVUS_URL: "https://fresh.korvus.test" }, dataDir: tmp(), fetchFn: fake(), auto: false });
  const fr = await fresh.run("korvus"); assert.equal(fr.ok, true); assert.match(fr.note, /delayed board is empty/);
  assert.deepEqual([fresh.public({ paid: true }).length, fresh.public().length], [1, 0], "free accounts see nothing rather than a live price");
  let t = 1_800_000_000_000; const f = startFeeds({ env: KV, dataDir: tmp(), fetchFn: fake(), auto: false, now: () => t }); await f.run("korvus");
  t += 119_000; assert.equal(f.public({ paid: true }).length, 1);
  t += 2_000; assert.deepEqual([f.public({ paid: true }).length, f.public().length], [0, 0], "two minutes without an answer and the board is taken down");
});

test("each account is sent the board its plan allows", async () => {
  const s = await boot({ ADMIN_TOKEN: "owner-secret-for-tests", OWNER_EMAILS: "trader1@example.com", ...KV }, { feedOptions: { auto: false, fetchFn: fake(), pause: async () => {} } });
  assert.equal((await s.client().get("/api/prices")).status, 401);
  const owner = s.client(), free = s.client(); await owner.post("/api/auth/signup", account(1)); await free.post("/api/auth/signup", account(2));
  assert.deepEqual((await free.get("/api/prices")).json, { source: null, every: 300 });
  await s.feeds.run("korvus"); await s.feeds.run("nyfed");
  const mine = (await owner.get("/api/feeds")).json.sources, theirs = (await free.get("/api/feeds")).json.sources;
  assert.deepEqual([mine.map((x) => x.id), mine[1].tier, mine[1].readings[0].text], [["nyfed", "korvus"], "live", "6,891.00"]);
  assert.deepEqual([theirs.map((x) => x.id), theirs[1].tier, theirs[1].readings[0].text], [["nyfed", "korvus"], "delayed", "6,885.00"]);
  const fast = await owner.get("/api/prices"), slow = await free.get("/api/prices");
  assert.deepEqual([fast.json.every, fast.json.source.tier, fast.json.source.readings.length, fast.headers.get("cache-control")], [3, "live", 8, "no-store"]);
  assert.deepEqual([slow.json.every, slow.json.source.tier, slow.json.source.readings.length], [60, "delayed", 3]);
  assert.equal(JSON.stringify(slow.json).includes("6,891"), false);
  const adm = s.client(); await adm.post("/api/admin/login", { token: "owner-secret-for-tests" });
  const row = (await adm.get("/api/admin/keys")).json.feeds.find((x) => x.id === "korvus"); assert.deepEqual([row.key2, row.key2Set, row.readings], ["KORVUS_KEY", true, 8]);
  assert.equal(JSON.stringify(row).includes("karasu-shared-key-000"), false);
  s.close();
});

test("feeds keep the history behind each figure, and the week's positions by trader group", async () => {
  const f = startFeeds({ env: { EIA_API_KEY: "eia-secret-key", FRED_API_KEY: "fred-secret-key" }, dataDir: tmp(), fetchFn: fake(), auto: false, pause: async () => {}, today: NOW });
  assert.deepEqual(f.series(), { series: {}, detail: {} });
  for (const id of ["cftc", "eia", "fred", "nyfed", "bls", "treasury"]) assert.equal((await f.run(id)).ok, true, id);
  const { series, detail } = f.series();
  assert.deepEqual(series["cot/CL"], [["2026-11-17", 168000], ["2026-11-24", 180000]], "oldest first");
  const p = detail["pos/CL"];
  assert.deepEqual([p.week, p.date, p.longs, p.longsChg, p.shorts, p.shortsChg, p.weeks], ["Week to Nov 24th, 2026", "2026-11-24", 250000, 10000, 70000, -2000, 2]);
  assert.deepEqual(p.groups, [["Producers", -460000, -20000], ["Swap dealers", 280000, 10000], ["Managed money", 180000, 12000], ["Other reportables", 30000, null]]);
  assert.deepEqual([p.longsYear.lo, p.longsYear.hi, p.shortsYear.avg], [240000, 250000, 71000]);
  assert.deepEqual(detail["pos/LE"].groups, [["Managed money", -20000, null]], "a group the report did not carry is left out, not guessed");
  assert.deepEqual(series["PET.WCESTUS1.W"], [["2026-11-13", 424.1], ["2026-11-20", 421]]);
  const b = detail["spot/BZ"], days = series["spot/BZ"];
  assert.deepEqual([b.name, b.lastAt, b.high, b.highAt, b.low, b.lowAt, days.length, days[days.length - 1][0]], ["Brent spot", "2026-11-27", 114.29, "2026-10-30", 59.32, "2026-04-01", 260, "2026-11-27"]);
  assert.equal(days[0][0] < days[1][0], true); assert.equal(Math.abs(b.avg100 - days.slice(-100).reduce((a, d) => a + d[1], 0) / 100) < 1e-9, true); assert.equal(b.avgDays, 100);
  assert.equal(detail["spot/CL"].name, "WTI spot");
  assert.equal("spot/NG" in series || "spot/NG" in detail, false, "a price series that stops weeks ago is not shown as current");
  assert.match(f.status().find((s) => s.id === "eia").note, /No daily price history for: Henry Hub spot gas\./);
  assert.deepEqual(series.DTWEXBGS, [["2026-11-19", 121.5], ["2026-11-20", 121.84]]);
  assert.deepEqual(series["unsecured/effr"], [["2026-11-25", 3.83], ["2026-11-27", 3.88]]);
  assert.deepEqual([series.LNS14000000.length, series.CUUR0000SA0.length, series.BC_10YEAR.length], [2, 1, 2]);
  assert.equal(series.LNS14000000[0][0] < series.LNS14000000[1][0], true);
  assert.equal(JSON.stringify(f.public()).includes('"series"'), false, "history stays out of the list the page asks for every few minutes");
});

test("the history route needs a sign-in and serves both plans", async () => {
  const s = await boot({}, { feedOptions: { auto: false, fetchFn: fake(), pause: async () => {}, today: NOW } });
  assert.equal((await s.client().get("/api/series")).status, 401);
  const c = s.client(); await c.post("/api/auth/signup", account(1)); await s.feeds.run("cftc");
  const r = await c.get("/api/series");
  assert.equal(r.status, 200); assert.equal(r.json.series["cot/CL"].length, 2); assert.equal(r.json.detail["pos/CL"].longs, 250000); assert.match(r.headers.get("cache-control"), /private/);
  s.close();
});

test("state and country panels get their figures: jobs and awards by state, and the World Bank's latest year by country", async () => {
  const calls = [], f = startFeeds({ env: {}, dataDir: tmp(), fetchFn: fake(calls), auto: false, pause: async () => {}, today: NOW });
  for (const id of ["usaspending", "bls", "worldbank"]) assert.equal((await f.run(id)).ok, true, id);
  const { detail } = f.series();
  assert.deepEqual([Object.keys(detail.stateAwards.by).length, detail.stateAwards.by.TX, detail.stateAwards.asOf], [51, { text: "$48.2B", perPerson: 1580.5 }, "12 months to Nov 29th, 2026"]);
  assert.deepEqual([Object.keys(detail.stateJobs.by).length, detail.stateJobs.by.TX, detail.stateJobs.by.CA.rate], [51, { rate: 4.1, month: "October 2026", was: 4.0 }, 3.5], "the newest month is taken, and an annual average is never mistaken for one");
  assert.equal(calls.filter((u) => u.includes("api.bls.gov")).length, 4, "without a key: one request for the national series and three of 25 for the states");
  const c = detail.countries;
  assert.deepEqual([c["United States"].gdp, c["United States"].growth, c.Russia.people[1], c["South Korea"].inflation[1]], [[2.9e13, "2025"], [2.8, "2025"], "2025", "2025"], "World Bank names are matched to the map's by country code");
  assert.equal("jobless" in c.Germany, false, "a figure a country has not published is left out"); assert.equal("World" in c || "Russian Federation" in c, false); assert.equal("trade" in c["United States"], false);
  const wb = f.status().find((s) => s.id === "worldbank"); assert.match(wb.note, /Thin or missing: NE\.TRD\.GNFS\.ZS/);
  assert.deepEqual(f.public().find((s) => s.id === "worldbank").readings.map((r) => [r.label, r.text, r.period, r.desk]), [["World economy, growth in the year", "3.9%", "2025", "macro"], ["World inflation in the year", "4.1%", "2025", "macro"]]);
});

test("Run now answers within seconds even when a source takes minutes, and the run carries on", async () => {
  const slow = { id: "slow", name: "Slow source", every: 3_600_000, what: "A source that takes its time",
    run: async () => { await wait(350); return { readings: [{ key: "x", label: "X", value: 1, text: "1", change: "", period: "Today", desk: "macro", note: "" }], note: "" }; } };
  const s = await boot({ ADMIN_TOKEN: "owner-token-for-tests-0001" }, { feedOptions: { auto: false, sources: [slow], runWait: 60 } });
  try {
    const c = s.client(), tok = { "X-Admin-Token": "owner-token-for-tests-0001" };
    const first = (await c.post("/api/admin/feeds/slow/run", {}, tok)).json;
    assert.deepEqual([first.started, first.feed.running, first.feed.name], [true, true, "Slow source"], "the page is told the run is still going");
    assert.equal((await c.post("/api/admin/feeds/nonsense/run", {}, tok)).status, 404);
    await wait(500);
    const row = (await c.get("/api/admin/keys", tok)).json.feeds.find((f) => f.id === "slow");
    assert.deepEqual([row.running, row.ok, row.readings], [false, true, 1], "and the run finished on its own");
    const again = (await c.post("/api/admin/feeds/slow/run", {}, tok)).json;
    assert.equal(again.started, true);
  } finally { await wait(450); s.close(); }
});

test("the Census feed reads the newest published month of port trade and sets it against a year earlier", async () => {
  const calls = [], f = startFeeds({ env: { CENSUS_API_KEY: "census-key-000" }, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "karasu-feed-")), fetchFn: fake(calls), auto: false, pause: async () => {}, today: NOW });
  const row = await f.run("census"); assert.equal(row.ok, true, row.error);
  const r = Object.fromEntries(f.public({ paid: true }).find((s) => s.id === "census").readings.map((x) => [x.key, x]));
  // Oct 2026 is not out on Nov 29th (a 204 with no body), so the feed steps back to September
  assert.ok(calls.some((u) => u.includes("/imports/porths") && u.includes("time=2026-10")) && calls.some((u) => u.includes("time=2025-09")));
  assert.ok(calls.filter((u) => u.includes("api.census.gov")).every((u) => (u.includes("get=PORT,PORT_NAME,") || u.includes("get=CTY_CODE,CTY_NAME,")) && u.includes("key=census-key-000")));
  assert.deepEqual([r["census/imp"].text, r["census/imp"].change, r["census/imp"].period, r["census/imp"].desk], ["$100.0B", "up 11.1% on the year", "Sep 2026", "goods"]);
  assert.equal(r["census/exp"].text, "$60.0B");
  assert.deepEqual([r["census/box"].text, r["census/boxwt"].text, r["census/boxwt"].change], ["$52.5B", "8.60M tonnes", "up 11.1% on the year"]);
  assert.deepEqual([r["census/box/la"].label, r["census/box/la"].text], ["Los Angeles: containerized imports", "$18.0B"], "the seaport, not the airport of the same city");
  assert.deepEqual([r["census/imp/lrd"].label, r["census/imp/lrd"].text], ["Laredo: imports", "$17.0B"]);
  assert.equal(Object.keys(r).length, 13); assert.match(row.note, /revises earlier months/);
  // trade with each country: the three largest on the desk, every country for the map's panels, and groups of countries left out
  assert.deepEqual([r["census/cty/2010"].label, r["census/cty/2010"].text, r["census/cty/2010"].change], ["US imports from Mexico", "$45.0B", "up 11.1% on the year"]); assert.ok(r["census/cty/1220"] && r["census/cty/5700"] && !r["census/cty/0003"]);
  const trade = f.series().detail.trade; assert.equal(trade.month, "Sep 2026"); assert.deepEqual(trade.by["South Korea"], { imp: 11e9, exp: 6e9, impWas: 9.9e9, expWas: 5.4e9 }); assert.ok(trade.by["Côte d'Ivoire"] && trade.by.China && !trade.by["European Union"] && !trade.by["Total For All Countries"]);
  // a key that was never activated gets a plain reason, and the key is not in it
  const bad = startFeeds({ env: { CENSUS_API_KEY: "census-not-activated" }, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "karasu-feed-")), fetchFn: fake(), auto: false, pause: async () => {}, today: NOW });
  const b = await bad.run("census"); assert.equal(b.ok, false); assert.match(b.error, /key is not valid.*activated from the email/); assert.ok(!b.error.includes("census-not-activated"));
  // Census turns down the container fields: the feed falls back to the two fields its guide documents, and says so
  const lean = startFeeds({ env: { CENSUS_API_KEY: "census-lean-key" }, dataDir: fs.mkdtempSync(path.join(os.tmpdir(), "karasu-feed-")), fetchFn: fake(), auto: false, pause: async () => {}, today: NOW });
  const l = await lean.run("census"); assert.equal(l.ok, true, l.error); assert.match(l.note, /turned down the container fields/);
  const lr = Object.fromEntries(lean.public({ paid: true }).find((s) => s.id === "census").readings.map((x) => [x.key, x]));
  assert.deepEqual([lr["census/imp"].text, lr["census/imp/la"].text, lr["census/box"]], ["$100.0B", "$20.0B", undefined]);
});
