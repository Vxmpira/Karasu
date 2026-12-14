// The open map's data and the company pages on their own. No server and no library, so these run with plain `node --test`.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { publicPoints, publicShips, companyIndex, capLabel, companyBody, peersOf, directoryBody, letterOf } from "../server/public.mjs";

const box = { window: {} }; vm.runInNewContext(fs.readFileSync(new URL("../web/app/data.js", import.meta.url), "utf8"), box);
const K = box.window.KARASU, firms = companyIndex(JSON.parse(fs.readFileSync(new URL("../web/app/companies.json", import.meta.url), "utf8")));

test("the open map gets facts only: no read, no tone, no tied companies", () => {
  const { points } = publicPoints(K);
  assert.equal(points.length, K.points.filter((p) => p.hot).length);
  for (const p of points) { for (const k of ["read", "readLabel", "tone", "horizon", "checks", "tied", "corr", "weight"]) assert.ok(!(k in p), p.id + " has " + k); assert.ok(p.src && p.when && Array.isArray(p.ll)); }
});

test("public ships are thinned, rounded and carry no names or ids", () => {
  const ships = Array.from({ length: 5000 }, (_, i) => ({ id: "2" + String(i).padStart(8, "0"), name: "SHIP " + i, lat: 10.123456 + i / 1e4, lon: 20.98765, type: i % 2 ? "Tanker" : "Cargo", sog: i % 3 }));
  const r = publicShips(ships, { limit: 1000, now: 1 });
  assert.equal(r.total, 5000); assert.ok(r.shown <= 1000 && r.shown > 900);
  assert.deepEqual(r.ships[0], [20.99, 10.12, 1, 0]);
  assert.ok(!JSON.stringify(r).includes("SHIP"));
});

test("company pages: facts and tied points, the read stays locked, thin pages link to peers", () => {
  const wmt = firms.get("WMT"); assert.ok(wmt);
  const html = companyBody(wmt, K, { peers: peersOf(wmt, firms) });
  assert.match(html, /Walmart/); assert.match(html, /Open it free/); assert.match(html, /application\/ld\+json/);
  for (const p of K.points.filter((x) => x.hot && (x.tied || []).some((t) => t[0] === "WMT"))) { assert.ok(html.includes(p.name.replace(/&/g, "&amp;"))); if (p.read) assert.ok(!html.includes(p.read.slice(0, 40)), "the read stays out"); }
  for (const t of K.points.flatMap((p) => (p.tied || []).filter((x) => x[0] === "WMT"))) if (t[2]) assert.ok(!html.includes(t[2]), "the tie note stays out");
  assert.ok(!/\u2014|\u2013/.test(html), "no long dashes");
  assert.equal(capLabel(4978144), "$4.98T"); assert.equal(capLabel(2500), "$2.5B"); assert.equal(capLabel(800), "$800M"); assert.equal(capLabel(0), "");
});

test("the directory pages by letter", () => {
  assert.equal(letterOf("w"), "W"); assert.equal(letterOf("0-9"), "#"); assert.equal(letterOf("ww"), null);
  const w = directoryBody(firms, "W"); assert.match(w, /href="\/company\/WMT"/); assert.ok(!/href="\/company\/AAPL"/.test(w));
  assert.match(directoryBody(firms), /href="\/company\/AAPL"/);
});
