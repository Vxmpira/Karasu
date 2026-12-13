import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/* basemap.js runs in the page; here it is loaded with a stand-in window, as data.js is in other tests */
const win = {};
new Function("window", readFileSync(new URL("../web/app/basemap.js", import.meta.url), "utf8"))(win);
const B = win.KarasuBase;

/* the terminal's own projection: d3.geoMercator().scale(BW / 2pi).translate([BW / 2, 358.5]), written out */
const BW = 1000, S = BW / (2 * Math.PI), TX = BW / 2, TY = 358.5, R = Math.PI / 180;
const proj = ([lon, lat]) => [TX + S * lon * R, TY - S * Math.log(Math.tan(Math.PI / 4 + lat * R / 2))];
const invert = ([x, y]) => [(x - TX) / S / R, (2 * Math.atan(Math.exp((TY - y) / S)) - Math.PI / 2) / R];
const apply = (t, p) => [t.x + t.k * p[0], t.y + t.k * p[1]];

/* where a tile map puts a place on screen, from its center and zoom (Web Mercator, 512 px tiles) */
function tileScreen(cam, W, H, [lon, lat]) {
  const ws = 512 * Math.pow(2, cam.zoom);
  const X = (l) => ws * (l + 180) / 360, Y = (p) => ws * (1 - Math.log(Math.tan(Math.PI / 4 + p * R / 2)) / Math.PI) / 2;
  return [X(lon) - X(cam.center[0]) + W / 2, Y(lat) - Y(cam.center[1]) + H / 2];
}

test("the tile camera lines up with the terminal's own map at every zoom", () => {
  const places = [[-90.07, 29.95], [4.48, 51.92], [103.8, 1.29], [-74.0, 40.7], [31.2, 30.0], [-58.4, -34.6]];
  for (const [W, H] of [[1280, 720], [390, 640], [1920, 1080]]) {
    const k0 = W / BW;
    for (const rel of [1, 3, 17, 90, 600, 512 * 2 ** B.ZMAX / W]) {
      for (const p of places) {
        const k = k0 * rel, c = proj(p), t = { k, x: W / 2 - k * c[0] + 37, y: H / 2 - k * c[1] - 21 };
        const cam = B.camera(t, W, H, BW, invert);
        for (const q of places) {
          const a = apply(t, proj(q)), b = tileScreen(cam, W, H, q);
          if (Math.abs(a[0]) > 5 * W || Math.abs(a[1]) > 5 * H) continue; /* far off screen, where rounding does not matter */
          assert.ok(Math.abs(a[0] - b[0]) < 0.05 && Math.abs(a[1] - b[1]) < 0.05, `off by ${(a[0] - b[0]).toFixed(3)},${(a[1] - b[1]).toFixed(3)} at ${rel}x`);
        }
      }
    }
  }
});

test("the deepest zoom reaches street level", () => {
  const W = 1280, k0 = W / BW, rel = 512 * 2 ** B.ZMAX / W;
  const cam = B.camera({ k: k0 * rel, x: 0, y: 0 }, W, 720, BW, invert);
  assert.ok(Math.abs(cam.zoom - B.ZMAX) < 1e-9);
  assert.ok(B.ZMAX >= 13, "streams and small rivers show from zoom 10, streets from 12");
});

test("the dark style is complete and reads only OpenMapTiles layers", () => {
  const st = B.style();
  assert.equal(st.version, 8);
  assert.match(st.glyphs, /^https:\/\/tiles\.openfreemap\.org\/fonts\/\{fontstack\}\/\{range\}\.pbf$/);
  assert.equal(st.sources.omt.url, "https://tiles.openfreemap.org/planet");
  const ids = st.layers.map((l) => l.id);
  assert.equal(new Set(ids).size, ids.length, "layer ids are unique");
  const OMT = new Set(["water", "waterway", "landcover", "landuse", "park", "boundary", "transportation", "transportation_name", "place", "water_name", "building", "aeroway", "mountain_peak", "poi", "housenumber"]);
  for (const l of st.layers) {
    if (l.type === "background") continue;
    assert.ok(st.sources[l.source], `${l.id} uses a source that exists`);
    assert.ok(OMT.has(l["source-layer"]), `${l.id} reads ${l["source-layer"]}`);
  }
  for (const want of ["water", "river", "stream", "waterway-name"]) assert.ok(ids.includes(want), `has ${want}`);
});

test("without the map library it reports that it cannot start, and the outline map stays", () => {
  assert.equal(B.start({}, { BW, invert }), null);
});

test("it follows the terminal's view, and gives up on a WebGL error so the outline map can take over", () => {
  const calls = [], handlers = {};
  class FakeMap {
    constructor(o) { this.o = o; }
    on(ev, f) { (handlers[ev] ||= []).push(f); }
    jumpTo(c) { calls.push(["jump", c]); }
    redraw() { calls.push(["redraw"]); }
    resize() { calls.push(["resize"]); }
    remove() { calls.push(["remove"]); }
  }
  const w = { maplibregl: { Map: FakeMap }, devicePixelRatio: 3 };
  new Function("window", readFileSync(new URL("../web/app/basemap.js", import.meta.url), "utf8"))(w);
  const el = { textContent: "x", style: {} };
  let failed = null;
  const tb = w.KarasuBase.start(el, { BW, invert, onFail: (why) => { failed = why; } });
  assert.ok(tb);
  handlers.data[0]({ dataType: "source", tile: {} }); /* a tile arrived, so the wait for tiles is over */
  const W = 1280, H = 720, k0 = W / BW, t = { k: k0 * 4, x: -600, y: -900 };
  tb.sync(t, W, H); tb.sync(t, W, H);
  assert.deepEqual(calls.map((c) => c[0]), ["jump", "redraw"], "the same view is not painted twice");
  assert.ok(Math.abs(calls[0][1].zoom - Math.log2(BW * t.k / 512)) < 1e-9);
  handlers.error[0]({ error: new Error("WebGL context lost") });
  assert.equal(failed, "webgl");
  assert.equal(el.style.display, "none");
  assert.equal(tb.alive(), false);
});
