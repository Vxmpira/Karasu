// Builds the zoomed-in map layers from Natural Earth (public domain). Run it from a folder holding these files from
// github.com/nvkelso/natural-earth-vector (geojson/): ne_10m_rivers_lake_centerlines, ne_10m_rivers_europe,
// ne_10m_rivers_north_america, ne_10m_lakes, ne_10m_lakes_europe (.geojson), with topojson and world-atlas installed.
//   node build-geo.mjs 0.3 0.3     (fraction of points kept: water, land)  then copy both files to web/app/
//   water.json  rivers, canals and lakes, in two tiers (a: major, b: detail)
//   land10.json the 1:10m coastline, used past about 7x zoom
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(process.cwd() + "/");
const topo = require("topojson-server"), simp = require("topojson-simplify"), client = require("topojson-client");
const rd = (f) => JSON.parse(fs.readFileSync(f + ".geojson", "utf8")).features;
const geom = (fs_) => ({ type: "GeometryCollection", geometries: fs_.map((f) => f.geometry).filter(Boolean) });
const rank = (f) => Number(f.properties.scalerank ?? f.properties.SCALERANK ?? 99);
const rivers = rd("ne_10m_rivers_lake_centerlines"), eu = rd("ne_10m_rivers_europe"), na = rd("ne_10m_rivers_north_america");
const lakes = rd("ne_10m_lakes"), lakesEu = rd("ne_10m_lakes_europe");
console.log("ranks rivers", [...new Set(rivers.map(rank))].sort((a, b) => a - b).join(" "), "| eu", [...new Set(eu.map(rank))].sort((a, b) => a - b).join(" "), "| na", [...new Set(na.map(rank))].sort((a, b) => a - b).join(" "), "| lakes", [...new Set(lakes.map(rank))].sort((a, b) => a - b).join(" "));
const A = rivers.filter((f) => rank(f) <= 6), B = rivers.filter((f) => rank(f) > 6 && rank(f) <= 9).concat(eu.filter((f) => rank(f) <= 10), na.filter((f) => rank(f) <= 10));
const LA = lakes.filter((f) => rank(f) <= 3), LB = lakes.filter((f) => rank(f) > 3 && rank(f) <= 8).concat(lakesEu);
console.log("counts", A.length, B.length, LA.length, LB.length);
let t = topo.topology({ ra: geom(A), rb: geom(B), la: geom(LA), lb: geom(LB) }, 5e4);
t = simp.presimplify(t); t = simp.simplify(t, simp.quantile(t, Number(process.argv[2] || 0.35))); t = client.quantize(t, 5e4);
fs.writeFileSync("water.json", JSON.stringify(t)); console.log("water.json", fs.statSync("water.json").size);
let l = JSON.parse(fs.readFileSync(require.resolve("world-atlas/land-10m.json"), "utf8"));
l = simp.presimplify(l); l = simp.simplify(l, simp.quantile(l, Number(process.argv[3] || 0.45)));
l = client.quantize(l, 1e5); fs.writeFileSync("land10.json", JSON.stringify(l)); console.log("land10.json", fs.statSync("land10.json").size, Object.keys(l.objects));
