// Builds the city list that puts companies on the map (server/geo/places.json), and the company sites for the bundled
// stand-in company list (web/app/sites.json) so the preview and a server without the SEC list still show companies.
//
// Source: GeoNames cities with 1,000 people or more, as packed by the all-the-cities npm package (code MIT, data CC BY 4.0,
// which asks for a visible credit: the map's company cards carry it). Free, no key, no account.
//
//   npm install --no-save all-the-cities@3.1.0
//   node scripts/build-hq.mjs
//
// Kept: every US city with its state, every city outside the US with 15,000 people or more with its country, and every city
// in the small places where many listed companies file their address (Bermuda, the Cayman Islands, Ireland, Luxembourg and the like).
// Where two places share a name in one state or country, the larger one is kept.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { normCity, buildSites } from "../server/sites.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const require = createRequire(import.meta.url);
let cities;
try { cities = require("all-the-cities"); } catch { throw new Error("Run `npm install --no-save all-the-cities@3.1.0` first."); }

const SMALL = new Set("BM KY VG JE GG IM LU MC LI PR VI BS CW GI MT CY IE SG".split(" "));
const us = {}, world = {}, pop = {};
const r3 = (v) => Math.round(v * 1000) / 1000;
for (const c of cities) {
  const isUS = c.country === "US";
  if (!isUS && c.population < 15000 && !SMALL.has(c.country)) continue;
  const key = normCity(c.name) + "|" + (isUS ? c.adminCode : c.country), into = isUS ? us : world;
  if (pop[key] !== undefined && pop[key] >= c.population) continue;
  pop[key] = c.population; into[key] = [r3(c.loc.coordinates[0]), r3(c.loc.coordinates[1])];
}
// country names in English to codes, for the SEC's country descriptions
const names = {}, dn = new Intl.DisplayNames(["en"], { type: "region" });
for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
  const code = String.fromCharCode(a, b); let n; try { n = dn.of(code); } catch { continue; }
  if (n && n !== code && !/unknown/i.test(n)) names[normCity(n)] = code;
}
const src = "GeoNames cities of 1,000 people or more (geonames.org, CC BY 4.0), through the all-the-cities package";
const places = { src, builtAt: new Date().toISOString().slice(0, 10), us, world, names };
fs.mkdirSync(path.join(root, "server", "geo"), { recursive: true });
fs.writeFileSync(path.join(root, "server", "geo", "places.json"), JSON.stringify(places));
console.log(`places.json: ${Object.keys(us).length} US cities, ${Object.keys(world).length} cities elsewhere, ${Object.keys(names).length} country names`);

const bundled = JSON.parse(fs.readFileSync(path.join(root, "web", "app", "companies.json"), "utf8"));
const b = buildSites(bundled, places);
fs.writeFileSync(path.join(root, "web", "app", "sites.json"), JSON.stringify({ asof: "bundled list", src, fields: ["s", "lon", "lat"], rows: b.rows, placed: b.placed, missed: b.missed }));
console.log(`sites.json (bundled list): ${b.placed} placed, ${b.missed} with a city not found (${b.missedUS} in the US)`);
