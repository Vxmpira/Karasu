// The second round of sources: earthquakes, weather warnings, the power grid, central banks, the FDA and the sanctions list.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startFeeds } from "../server/feeds.mjs";
import { csvRows, FDA_FIRMS } from "../server/world.mjs";
import { fake, NOW } from "./fake-sources.mjs";
import { boot, account } from "./helpers.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "karasu-world-"));
const start = (env = {}, calls = []) => startFeeds({ env, dataDir: tmp(), fetchFn: fake(calls), auto: false, pause: async () => {}, today: NOW });
const byKey = (f, id) => Object.fromEntries(f.public().find((s) => s.id === id).readings.map((r) => [r.key, r]));

test("delimited text is split with quotes, doubled quotes and line breaks handled", () => {
  assert.deepEqual(csvRows('1,"A, B",-0- \r\n2,"say ""hi""","two\nlines"\n\n3,x,y'), [["1", "A, B", "-0- "], ["2", 'say "hi"', "two\nlines"], ["3", "x", "y"]]);
});

test("earthquakes: only real quakes are kept, newest first, with the strongest named", async () => {
  const f = start(); const row = await f.run("usgs"); assert.equal(row.ok, true, row.error);
  const r = byKey(f, "usgs"), q = f.series().detail.quakes;
  assert.deepEqual([r["usgs/count"].text, r["usgs/count"].change, r["usgs/count"].period], ["3", "1 of magnitude 6 or more", "7 days to Nov 29th, 2026"]);
  assert.deepEqual([r["usgs/top"].text, r["usgs/top"].period, r["usgs/top"].note], ["Magnitude 6.4", "Nov 28th, 2026 03:10 UTC", "88 km E of Hualien City, Taiwan, 18 km deep."]);
  assert.deepEqual(q.list.map((x) => x.id), ["us1", "us2", "ci3"], "a quarry blast and a quake with no magnitude are left out");
  assert.deepEqual([q.list[0].ll, q.list[0].alert, q.list[0].url], [[122.5, 23.9], "yellow", "https://earthquake.usgs.gov/earthquakes/eventpage/us1"]);
  assert.ok(f.public().find((s) => s.id === "usgs").readings.every((x) => x.quiet), "counts stay off the map's live feed: the quakes are on the map itself");
});

test("weather warnings: counted by state, with open water, cancelled and test messages left out", async () => {
  const f = start(); const row = await f.run("nws"); assert.equal(row.ok, true, row.error);
  const a = f.series().detail.alerts, r = byKey(f, "nws")["nws/states"];
  assert.deepEqual(Object.keys(a.by).sort(), ["CA", "MN", "TX", "WI"]);
  assert.deepEqual(a.by.MN, [{ event: "Winter Storm Warning", n: 2, zones: 3, ends: Date.parse("2026-11-30T18:00:00-06:00"), sev: 2 }], "two warnings that share a zone count that zone once");
  assert.deepEqual(a.by.TX[0], { event: "Freeze Warning", n: 1, zones: 2, ends: Date.parse("2026-11-30T09:00:00-06:00"), sev: 1 });
  assert.equal(r.text, "4"); assert.equal(r.period, "Nov 29th, 2026 08:50 UTC"); assert.match(r.note, /^Winter Storm Warning in 2 states, /);
});

test("the power grid: the newest reported hour for each region against a day earlier, and reactors that are down", async () => {
  const calls = [], f = start({ EIA_API_KEY: "eia-secret-key" }, calls); const row = await f.run("grid"); assert.equal(row.ok, true, row.error);
  const r = byKey(f, "grid");
  assert.deepEqual([r["grid/ERCO"].label, r["grid/ERCO"].text, r["grid/ERCO"].change, r["grid/ERCO"].period], ["Power demand: Texas (ERCOT)", "54.6 GW", "up 5.0% on the same hour a day earlier", "Hour to Nov 29th, 2026 08:00 UTC"]);
  assert.match(r["grid/ERCO"].note, /^Day-ahead forecast for the hour: 53\.5 GW\./);
  assert.equal(r["grid/NYIS"].period, "Hour to Nov 29th, 2026 07:00 UTC", "an hour reported as zero is not a reading: the hour before it is used");
  assert.equal(r["grid/US48"].quiet, false); assert.equal(r["grid/PJM"].quiet, true);
  assert.deepEqual([r["grid/nuclear"].text, r["grid/nuclear"].change, r["grid/nuclear"].period], ["6.1 GW", "up 0.9 GW on the day", "Nov 28th, 2026"]); assert.match(r["grid/nuclear"].note, /^6\.3% of the 97\.5 GW reactor fleet\./);
  assert.match(row.note, /No data for: Southwest Power Pool/); assert.equal(f.series().series["grid/ERCO"].length, 60);
  assert.equal((await start({}).run("grid")).tried, null, "it waits for the EIA key"); assert.ok(calls.every((u) => u.includes("api_key=eia-secret-key")));
  const bad = start({ EIA_API_KEY: "wrong-key-123456" }); const b = await bad.run("grid"); assert.equal(b.ok, false); assert.ok(!b.error.includes("wrong-key-123456"));
});

test("central banks: the rate, and the day it last moved", async () => {
  const f = start(); const row = await f.run("bis"); assert.equal(row.ok, true, row.error);
  const r = byKey(f, "bis"), p = f.series().detail.policy.by;
  assert.deepEqual([r["bis/US"].label, r["bis/US"].text, r["bis/US"].change, r["bis/US"].period, r["bis/US"].desk], ["Policy rate: Federal Reserve", "3.875%", "cut from 4.125% on Oct 29th, 2026", "Nov 27th, 2026", "macro"]);
  assert.deepEqual([r["bis/JP"].text, r["bis/JP"].change], ["0.75%", "raised from 0.50% on Nov 10th, 2026"]);
  assert.deepEqual([r["bis/GB"].text, r["bis/GB"].change], ["4.00%", "no change since before Jul 31st, 2026"]);
  assert.deepEqual(p["United States"], { rate: 3.875, asOf: "2026-11-27", was: 4.125, since: "2026-10-29", first: "2026-07-31" });
  assert.ok(p.Australia && !r["bis/KR"] && !p["South Korea"], "a bank with no usable figure is left out"); assert.match(f.public().find((s) => s.id === "bis").caveat, /Bank for International Settlements/);
});

test("the FDA: new approvals are originals only, recalls are the most serious class only, and large names carry their ticker", async () => {
  const f = start(); const row = await f.run("fda"); assert.equal(row.ok, true, row.error);
  const r = byKey(f, "fda");
  assert.deepEqual([r["fda/new"].text, r["fda/generic"].text, r["fda/new"].period, r["fda/new"].desk], ["2", "1", "45 days to Nov 29th, 2026", "health"], "a supplement to an old drug is not a new approval");
  assert.deepEqual([r["fda/NDA299001"].label, r["fda/NDA299001"].text, r["fda/NDA299001"].period, r["fda/NDA299001"].sym], ["Approved: Testavir", "Regeneron Pharmaceuticals", "Nov 18th, 2026", "REGN"]);
  assert.equal(r["fda/NDA299001"].note, "Examplimab Sodium. New Molecular Entity. Priority review. Application NDA299001."); assert.equal(r["fda/BLA799002"].sym, undefined);
  assert.deepEqual([r["fda/drugrecalls"].text, r["fda/devicerecalls"].text], ["1", "0"], "a class II recall is not counted, and no matches is an empty list");
  assert.deepEqual([r["fda/drug/D-0001-2027"].text, r["fda/drug/D-0001-2027"].sym, r["fda/drug/D-0001-2027"].note], ["Baxter Healthcare Corporation", "BAX", "Lack of sterility assurance."]);
  assert.deepEqual([r["fda/pma"].text, r["fda/pma/P250012"].label, r["fda/pma/P250012"].sym], ["1", "Device approved: Example Valve System", "MDT"]); assert.equal(row.note, "");
  // every ticker a firm name can be tied to is a listed company
  const listed = new Set(JSON.parse(fs.readFileSync(new URL("../web/app/companies.json", import.meta.url), "utf8")).rows.map((c) => c[0]));
  assert.deepEqual(FDA_FIRMS.map((x) => x[1]).filter((t) => !listed.has(t)), []);
});

test("the sanctions list: ships are read from it, additions are counted from the second reading, and a listed ship is marked", async () => {
  const s = await boot({ ADMIN_TOKEN: "owner-secret-for-tests" }, { feedOptions: { auto: false, fetchFn: fake(), pause: async () => {}, today: NOW } });
  try {
    const adm = s.client(); await adm.post("/api/admin/login", { token: "owner-secret-for-tests" });
    const first = (await adm.post("/api/admin/feeds/ofac/run", {})).json.feed; assert.equal(first.ok, true, first.error);
    const c = s.client(); await c.post("/api/auth/signup", account());
    const read = async () => Object.fromEntries((await c.get("/api/feeds")).json.sources.find((x) => x.id === "ofac").readings.map((r) => [r.key, r]));
    let r = await read();
    assert.deepEqual([r["ofac/ships"].text, r["ofac/ships"].change, r["ofac/all"].text, r["ofac/added"].text, r["ofac/added"].period], ["2", "", "1,202", "0 names", "Watching from Nov 29th, 2026"]);
    assert.equal((await adm.post("/api/admin/feeds/ofac/run", {})).json.feed.ok, true); r = await read();
    assert.deepEqual([r["ofac/ships"].text, r["ofac/ships"].change, r["ofac/added"].text], ["3", "1 added since Nov 29th, 2026", "2 names"]); assert.match(r["ofac/added"].note, /^Most under: RUSSIA-EO14024 \(2\)\./);
    const series = (await c.get("/api/series")).json.detail.sanctions; assert.deepEqual(series.added.map((a) => [a.name, a.type]), [["NEW HOLDINGS LTD", "entity"], ["LATE ARRIVAL", "vessel"]]);
    assert.ok(!JSON.stringify((await c.get("/api/series")).json).includes("9255933"), "the numbers ships are checked against stay on the server");
    // a ship in the fleet with a listed IMO number, one with a listed MMSI, and one that is on neither
    const pos = (id) => ({ MessageType: "PositionReport", MetaData: { MMSI: id }, Message: { PositionReport: { UserID: id, Latitude: 26, Longitude: 56, Sog: 0, Cog: 90, TrueHeading: 90, NavigationalStatus: 1 } } });
    const stat = (id, name, imo) => ({ MessageType: "ShipStaticData", MetaData: { MMSI: id, ShipName: name }, Message: { ShipStaticData: { UserID: id, Name: name, Type: 80, ImoNumber: imo } } });
    for (const [id, name, imo] of [[538000001, "RENAMED", 9300001], [314001038, "OCEAN TEST", 0], [538000003, "CLEAN", 9111111]]) { s.fleet.apply(stat(id, name, imo), Date.now()); s.fleet.apply(pos(id), Date.now()); }
    assert.deepEqual((await c.get("/api/ships/538000001")).json.listed, { name: "SILENT RUNNER", program: "RUSSIA-EO14024", source: "US Treasury, Office of Foreign Assets Control: Specially Designated Nationals list", by: "IMO number" });
    assert.equal((await c.get("/api/ships/314001038")).json.listed.by, "MMSI"); assert.equal((await c.get("/api/ships/538000003")).json.listed, undefined);
  } finally { s.close(); }
});
