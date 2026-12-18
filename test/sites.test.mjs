// Company sites on the map: the city of each company's SEC business address, from the GeoNames city list in server/geo.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { normCity, countryCode, buildSites } from "../server/sites.mjs";
import { boot, account } from "./helpers.mjs";

const places = JSON.parse(fs.readFileSync(new URL("../server/geo/places.json", import.meta.url), "utf8"));
const F = ["s", "n", "x", "c", "sec", "ind", "cap", "st", "city", "sp"];
const row = (s, city, st, c) => [s, s + " Inc.", "NYSE", c || (st ? "United States" : null), null, null, 0, st || null, city, null];

test("city names match however the filing spells them", () => {
  assert.equal(normCity("Saint Louis"), normCity("St. Louis"));
  assert.equal(normCity("ST LOUIS"), "st louis");
  assert.equal(normCity("Fort Worth"), normCity("Ft. Worth"));
  assert.equal(normCity("New York City"), "new york");
  assert.equal(normCity("Winston-Salem"), "winston salem");
  assert.equal(normCity("Zürich"), "zurich");
});

test("SEC country names become codes", () => {
  assert.equal(countryCode("Korea, Republic Of", places.names), "KR");
  assert.equal(countryCode("Ontario, Canada", places.names), "CA");
  assert.equal(countryCode("Virgin Islands, British", places.names), "VG");
  assert.equal(countryCode("Taiwan, Province Of China", places.names), "TW");
  assert.equal(countryCode("Israel", places.names), "IL");
  assert.equal(countryCode("United Kingdom", places.names), "GB");
  assert.equal(countryCode("", places.names), null);
});

test("each company goes to its own city, in its own state, and a city not on the list is left off and counted", () => {
  const b = buildSites({ fields: F, rows: [row("AAA", "Saint Louis", "MO"), row("BBB", "Portland", "OR"), row("CCC", "Portland", "ME"), row("DDD", "Nowhereville Xq", "TX"), row("EEE", null, "TX"), row("FFF", "Toronto", null, "Ontario, Canada")] }, places);
  const at = Object.fromEntries(b.rows.map((r) => [r[0], [r[1], r[2]]]));
  assert.ok(Math.abs(at.AAA[0] + 90.2) < .3 && Math.abs(at.AAA[1] - 38.63) < .3, "St. Louis");
  assert.ok(at.BBB[0] < -122 && at.CCC[0] > -71, "two Portlands, two states");
  assert.ok(Math.abs(at.FFF[1] - 43.7) < .3, "Toronto");
  assert.ok(!at.DDD && !at.EEE);
  assert.equal(b.placed, 4); assert.equal(b.missed, 1); assert.equal(b.missedUS, 1);
});

test("the bundled sites match the bundled company list", () => {
  const sites = JSON.parse(fs.readFileSync(new URL("../web/app/sites.json", import.meta.url), "utf8"));
  const listed = new Set(JSON.parse(fs.readFileSync(new URL("../web/app/companies.json", import.meta.url), "utf8")).rows.map((r) => r[0]));
  assert.ok(sites.rows.length > 400);
  for (const r of sites.rows) { assert.ok(listed.has(r[0]), r[0]); assert.ok(r[1] >= -180 && r[1] <= 180 && r[2] >= -90 && r[2] <= 90); }
  assert.match(sites.src, /GeoNames/);
});

test("the server places the collected company list, and only for a signed-in account", async () => {
  const s = await boot(); const c = s.client(); await c.post("/api/auth/signup", account());
  const before = await c.get("/app/sites.json"); assert.equal(before.status, 200); assert.ok(before.json.rows.length > 400);
  fs.writeFileSync(path.join(s.dataDir, "companies.json"), JSON.stringify({ asof: "test", fields: F, rows: [row("ZZZ", "Omaha", "NE"), row("YYY", "Nowhereville Xq", "NE")] }));
  const after = (await c.get("/app/sites.json")).json;
  assert.equal(after.rows.length, 1); assert.equal(after.rows[0][0], "ZZZ"); assert.equal(after.missed, 1);
  assert.equal((await s.client().get("/app/sites.json")).status, 302);
  s.close();
});
