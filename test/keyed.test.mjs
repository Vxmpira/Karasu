// The three feeds that wait for a free key: NASA FIRMS wildfires, UN Comtrade trade and USPTO patents.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startFeeds } from "../server/feeds.mjs";
import { PATENT_FIRMS } from "../server/keyed.mjs";
import { fake, NOW } from "./fake-sources.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "karasu-keyed-"));
const start = (env = {}, calls = []) => startFeeds({ env, dataDir: tmp(), fetchFn: fake(calls), auto: false, pause: async () => {}, today: NOW });
const byKey = (f, id) => Object.fromEntries(f.public().find((s) => s.id === id).readings.map((r) => [r.key, r]));

test("each of the three stays off until its key is set, and asks for nothing before then", async () => {
  const calls = [], f = start({}, calls);
  for (const id of ["firms", "comtrade", "patents"]) { const row = await f.run(id); assert.equal(row.on, false); assert.equal(row.tried, null); }
  assert.deepEqual(calls, []);
  assert.deepEqual(f.status().filter((s) => ["firms", "comtrade", "patents"].includes(s.id)).map((s) => s.env), ["FIRMS_MAP_KEY", "COMTRADE_API_KEY", "USPTO_API_KEY"]);
});

test("wildfires: counted worldwide and by region, with high confidence and the most intense fire named", async () => {
  const calls = [], f = start({ FIRMS_MAP_KEY: "firms-secret-key" }, calls); const row = await f.run("firms"); assert.equal(row.ok, true, row.error);
  const r = byKey(f, "firms");
  assert.deepEqual([r["firms/world"].text, r["firms/world"].change, r["firms/world"].period, r["firms/world"].desk], ["6", "2 high confidence", "24 hours to Nov 29th, 2026 08:42 UTC", "hazards"], "a broken row is skipped");
  assert.deepEqual([r["firms/west"].text, r["firms/west"].change, r["firms/amazon"].text, r["firms/australia"].change, r["firms/canada"].text], ["2", "1 high confidence", "2", "0 high confidence", "0"]);
  assert.deepEqual([r["firms/top"].text, r["firms/top"].period], ["212.7 MW", "Nov 29th, 2026 04:12 UTC"]); assert.match(r["firms/top"].note, /9\.50°S, 55\.20°W, in Brazil and the Amazon\.$/);
  assert.equal(r["firms/world"].quiet, undefined); assert.equal(r["firms/west"].quiet, true);
  assert.match(calls[0], /\/api\/area\/csv\/firms-secret-key\/VIIRS_SNPP_NRT\/world\/1$/);
  const bad = start({ FIRMS_MAP_KEY: "firms-wrong-key-123" }); const b = await bad.run("firms");
  assert.equal(b.ok, false); assert.match(b.error, /map key may be wrong/); assert.ok(!b.error.includes("firms-wrong-key-123"));
});

test("trade: each country's latest month against a year earlier, with breakdowns left out and a late country named", async () => {
  const calls = [], f = start({ COMTRADE_API_KEY: "comtrade-secret-key" }, calls); const row = await f.run("comtrade"); assert.equal(row.ok, true, row.error);
  const r = byKey(f, "comtrade");
  assert.deepEqual([r["comtrade/156/X"].label, r["comtrade/156/X"].text, r["comtrade/156/X"].change, r["comtrade/156/X"].period, r["comtrade/156/X"].desk], ["Goods exports: China", "$330.0B", "up 10.0% on a year earlier", "Oct 2026", "goods"], "a customs breakdown row is not added to the total");
  assert.equal(r["comtrade/156/X"].note, "As China reports it to the UN. Trade surplus for the month: $88.0B.");
  assert.deepEqual([r["comtrade/276/X"].period, r["comtrade/392/M"].text, r["comtrade/156/US"].label, r["comtrade/156/US"].text], ["Sep 2026", "$68.2B", "Exports to the United States: China", "$49.5B"]);
  assert.match(r["comtrade/392/X"].note, /Trade deficit for the month: \$2\.20B\./);
  assert.equal(row.note, "No month in the past six yet for: South Korea.");
  const u = new URL(calls[0]); assert.equal(u.searchParams.get("period"), "202610,202609,202608,202607,202606,202605,202510,202509,202508,202507,202506,202505");
  assert.equal(u.searchParams.get("reporterCode"), "156,276,392,410"); assert.ok(!calls[0].includes("comtrade-secret-key"), "the key goes in a header, never the address");
  const bad = start({ COMTRADE_API_KEY: "comtrade-wrong-key" }); const b = await bad.run("comtrade");
  assert.equal(b.ok, false); assert.match(b.error, /answered 401/); assert.ok(!b.error.includes("comtrade-wrong-key"));
});

test("patents: the total and each company's grants in 30 days, with either answer shape read and a failure named", async () => {
  const calls = [], f = start({ USPTO_API_KEY: "uspto-secret-key" }, calls); const row = await f.run("patents"); assert.equal(row.ok, true, row.error);
  const r = byKey(f, "patents");
  assert.deepEqual([r["patents/all"].text, r["patents/all"].period], ["27,125", "30 days to Nov 29th, 2026"]);
  assert.deepEqual([r["patents/AAPL"].label, r["patents/AAPL"].text, r["patents/AAPL"].sym], ["Patents granted: Apple", "212", "AAPL"]);
  assert.equal(r["patents/AAPL"].note, "Newest: Electronic device with a folding display, patent 12500001, granted Nov 24th, 2026.");
  assert.deepEqual([r["patents/INTC"].text, r["patents/INTC"].note], ["80", "Newest: Chip package with stacked dies, patent 12400002, granted Nov 17th, 2026."]);
  assert.deepEqual([r["patents/NVDA"].text, r["patents/NVDA"].note], ["0", ""], "no matches is a count of none");
  assert.equal(r["patents/SamsungElectronics"], undefined); assert.match(row.note, /^Samsung Electronics did not load: api\.uspto\.gov answered 500/);
  const u = new URL(calls[0]); assert.equal(u.searchParams.get("rangeFilters"), "applicationMetaData.grantDate 2026-10-30:2026-11-29");
  assert.ok(calls.every((c) => !c.includes("uspto-secret-key")));
  const bad = start({ USPTO_API_KEY: "uspto-wrong-key" }); const b = await bad.run("patents"); assert.equal(b.ok, false); assert.match(b.error, /answered 403/);
  // every ticker a company is tied to is a listed company
  const listed = new Set(JSON.parse(fs.readFileSync(new URL("../web/app/companies.json", import.meta.url), "utf8")).rows.map((c) => c[0]));
  assert.deepEqual(PATENT_FIRMS.map((x) => x[2]).filter((t) => t && !listed.has(t)), []);
});
