import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WebSocketServer } from "ws";
import { boot, wait, account } from "./helpers.mjs";
import { Fleet } from "../server/fleet.mjs";
import { PLACES, MIN_SHIPS, traffic, trafficLog } from "../server/places.mjs";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const pos = (id, lat, lon, sog = 10) => ({ MessageType: "PositionReport", MetaData: { MMSI: id }, Message: { PositionReport: { UserID: id, Latitude: lat, Longitude: lon, Sog: sog, Cog: 90, TrueHeading: 90, NavigationalStatus: sog ? 0 : 1 } } });
const stat = (id, name, type) => ({ MessageType: "ShipStaticData", MetaData: { MMSI: id, ShipName: name }, Message: { ShipStaticData: { UserID: id, Name: name, Type: type } } });
/* a world of ships: a third packed into one port, the rest spread over the oceans, in a fixed mix of kinds */
function world(n) {
  const f = new Fleet(), now = Date.now(); let seed = 5; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < n; i++) {
    const id = 200000000 + i * 7919, kind = rnd() < 0.12 ? 80 : rnd() < 0.4 ? 70 : 52, port = i % 3 === 0;
    f.apply(stat(id, "S" + i, kind), now); f.apply(pos(id, port ? 51 + rnd() * 2 : -55 + rnd() * 125, port ? 3 + rnd() * 3 : -180 + rnd() * 360, rnd() < 0.3 ? 0 : 12), now - i);
  }
  return f;
}
const kinds = (ships) => { const by = { Tanker: 0, Cargo: 0, Other: 0 }; for (const s of ships) by[s.type === "Tanker" || s.type === "Cargo" ? s.type : "Other"]++; return by; };

test("a wide view gets every kind of ship, spread over the view, and a busy port still looks busy", () => {
  const f = world(12000), r = f.query({ limit: 1500 }), by = kinds(r.ships);
  assert.equal(r.matched, 12000); assert.equal(r.ships.length, 1500); assert.equal(new Set(r.ships.map((s) => s.id)).size, 1500);
  // before this, the first 1,500 were all tankers, so a cargo filter on the world view showed nothing
  assert.ok(by.Tanker > 100 && by.Cargo > 100 && by.Other > 100, JSON.stringify(by));
  assert.deepEqual(r.by, kinds([...f.ships.values()]));
  const inPort = r.ships.filter((s) => s.lat >= 51 && s.lat <= 53 && s.lon >= 3 && s.lon <= 6).length;
  assert.ok(inPort > 200 && inPort < 800, "the port holds a third of the fleet and gets a fair share of the picture: " + inPort);
  // the oceans are covered too: ships are picked from far more places than the limit could reach by taking the newest
  const cells = new Set(r.ships.map((s) => Math.floor(s.lon / 10) + ":" + Math.floor(s.lat / 10))); assert.ok(cells.size > 250, "cells with a ship: " + cells.size);
  // the same ships come back the next time, so the map does not flicker between two answers
  assert.deepEqual(f.query({ limit: 1500 }).ships.map((s) => s.id).sort(), r.ships.map((s) => s.id).sort());
});

test("the ship filters are applied before the limit, and a small view is sent whole", () => {
  const f = world(6000);
  const cargo = f.query({ limit: 800, types: ["Cargo"] }); assert.equal(cargo.ships.length, 800); assert.ok(cargo.ships.every((s) => s.type === "Cargo")); assert.equal(cargo.matched, cargo.by.Cargo);
  const rest = f.query({ limit: 800, types: ["Other"] }); assert.ok(rest.ships.length && rest.ships.every((s) => s.type !== "Tanker" && s.type !== "Cargo"));
  const still = f.query({ limit: 800, stopped: true }); assert.ok(still.ships.length && still.ships.every((s) => s.sog < 0.5));
  const box = f.query({ bbox: [-40, -20, -30, -10], limit: 800 }); assert.equal(box.ships.length, box.matched); assert.ok(box.matched > 0 && box.matched < 800);
  assert.ok(box.ships.every((s) => s.lon >= -40 && s.lon <= -30 && s.lat >= -20 && s.lat <= -10));
  const line = f.query({ bbox: [170, -30, -170, 30], limit: 20 }); assert.equal(line.ships.length, 20); assert.ok(line.ships.every((s) => s.lon >= 170 || s.lon <= -170));
  for (const n of [1, 2, 7]) assert.equal(f.query({ limit: n }).ships.length, n);
});

test("the map is sent short rows, and a ship's full record when it is opened", async () => {
  const feed = new WebSocketServer({ port: 0, host: "127.0.0.1" }); await new Promise((r) => feed.on("listening", r));
  feed.on("connection", (ws) => ws.on("message", () => {
    ws.send(JSON.stringify(stat(538006090, "FRONT ALTA", 80))); ws.send(JSON.stringify(pos(538006090, 25.2, 56.4, 0)));
    ws.send(JSON.stringify(stat(211000001, "ELBE", 70))); ws.send(JSON.stringify(pos(211000001, 25.25, 56.45, 11.26)));
    ws.send(JSON.stringify(pos(244000002, 25.3, 56.5, 4)));
  }));
  const s = await boot({ AISSTREAM_API_KEY: "test-key", AISSTREAM_URL: `ws://127.0.0.1:${feed.address().port}` }, { feedOptions: { auto: false } });
  try {
    const c = s.client(); await c.post("/api/auth/signup", account());
    for (let i = 0; i < 60 && s.fleet.ships.size < 3; i++) await wait(50);
    const j = (await c.get("/api/ships?slim=1&names=1&bbox=50,20,60,30")).json;
    assert.equal(j.live, true); assert.deepEqual([j.total, j.matched, j.by], [3, 3, { Tanker: 1, Cargo: 1, Other: 1 }]);
    const rows = Object.fromEntries(j.ships.map((r) => [r[0], r]));
    assert.deepEqual(rows["538006090"].slice(1, 6), [56.4, 25.2, j.kinds.indexOf("Tanker"), 0, 90]); assert.equal(rows["538006090"][7], "FRONT ALTA");
    assert.deepEqual(rows["211000001"].slice(1, 6), [56.45, 25.25, j.kinds.indexOf("Cargo"), 11.3, 90]);
    assert.equal(j.kinds[rows["244000002"][3]], "Other"); assert.ok(rows["244000002"][6] >= 0 && rows["244000002"][6] < 30, "seconds since its last position");
    assert.equal((await c.get("/api/ships?slim=1&bbox=50,20,60,30")).json.ships[0].length, 7, "no names unless asked");
    assert.deepEqual((await c.get("/api/ships?slim=1&types=Cargo&bbox=50,20,60,30")).json.ships.map((r) => r[0]), ["211000001"]);
    assert.deepEqual((await c.get("/api/ships?slim=1&stopped=1&bbox=50,20,60,30")).json.ships.map((r) => r[0]), ["538006090"]);
    assert.equal((await c.get("/api/ships?slim=1&types=Submarine&bbox=50,20,60,30")).json.ships.length, 3, "a kind that does not exist filters nothing");
    const full = (await c.get("/api/ships/211000001")).json; assert.deepEqual([full.name, full.type, full.sog, full.lat], ["ELBE", "Cargo", 11.26, 25.25]);
  } finally { for (const ws of feed.clients) ws.terminate(); feed.close(); s.close(); }
});

test("a port is put on the map only when enough ships are heard there, with the count by kind", async () => {
  const f = new Fleet(), now = Date.now(), at = (id) => PLACES.find((p) => p.id === id);
  const put = (id, n, type, sog, base) => { const p = at(id); for (let i = 0; i < n; i++) { const m = base + i; f.apply(stat(m, "T" + m, type), now); f.apply(pos(m, p.ll[1] + (i % 5) * 0.01, p.ll[0] + (i % 7) * 0.01, sog), now); } };
  put("hormuz", 6, 80, 0, 300000000); put("hormuz", 9, 70, 12, 300001000); put("hormuz", 2, 52, 12, 300002000);
  put("antwerp", MIN_SHIPS - 1, 70, 12, 300003000);
  const seen = traffic(f, { now });
  assert.deepEqual(seen.map((p) => p.id), ["hormuz"], "four ships at Antwerp can be thin coverage, so Antwerp is not sent");
  const h = seen[0]; assert.deepEqual([h.n, h.tanker, h.cargo, h.other, h.stopped, h.km, h.layer, h.name], [17, 6, 9, 2, 6, 70, "energy", "Strait of Hormuz"]);
  put("antwerp", 1, 70, 12, 300004000); assert.deepEqual(traffic(f, { now }).map((p) => p.id).sort(), ["antwerp", "hormuz"]);

  // over the wire: nothing while there is no ship feed, never a made-up count
  const s = await boot({}); try {
    const c = s.client(); assert.equal((await c.get("/api/traffic")).status, 401);
    await c.post("/api/auth/signup", account()); assert.deepEqual((await c.get("/api/traffic")).json, { live: false, places: [] });
  } finally { s.close(); }
});

test("the list of places is sound: one of each, none overlapping, none on top of a point written by hand", () => {
  const rad = Math.PI / 180, km = (a, b) => { const x = Math.sin((b[1] - a[1]) * rad / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin((b[0] - a[0]) * rad / 2) ** 2; return 2 * 6371 * Math.asin(Math.sqrt(x)); };
  assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length);
  for (const p of PLACES) { assert.ok(Math.abs(p.ll[0]) <= 180 && Math.abs(p.ll[1]) < 80 && p.km >= 20 && p.km <= 100, p.id); assert.ok(["energy", "goods"].includes(p.layer) && ["port", "terminal", "passage"].includes(p.kind) && p.name && p.lab, p.id); }
  for (let i = 0; i < PLACES.length; i++) for (let j = i + 1; j < PLACES.length; j++) assert.ok(km(PLACES[i].ll, PLACES[j].ll) >= PLACES[i].km + PLACES[j].km, PLACES[i].id + " and " + PLACES[j].id + " would count the same ships");
  const w = {}; new Function("window", readFileSync(new URL("../web/app/data.js", import.meta.url), "utf8"))(w);
  for (const p of PLACES) { const q = w.KARASU.points.find((x) => x.id === p.id); if (!q) continue; assert.equal(q.hot, false, p.id + " is written by hand and must keep its own point"); assert.ok(km(p.ll, q.ll) < 5, p.id + " sits where its planned point sits"); }
});

test("ship counts are remembered hour by hour, with gaps left as gaps", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "karasu-traffic-")), H = 3600e3, t0 = Date.UTC(2026, 10, 20, 12, 10), place = PLACES.find((p) => p.id === "fujairah"), f = new Fleet();
  const hear = (n, at) => { for (let i = 0; i < n; i++) f.apply(pos(538100000 + i, place.ll[1] + i * 0.01, place.ll[0], 0), at); };
  let log = trafficLog(dir);
  assert.deepEqual(log.past("fujairah", t0), {}, "nothing is known before the first sample");
  hear(5, t0); log.take(f, t0); log.take(f, t0 + 20 * 60e3); assert.equal(log.samples("fujairah"), 1, "one sample an hour: a second look in the same hour replaces the first");
  hear(7, t0 + 144 * H); log.take(f, t0 + 144 * H);
  log = trafficLog(dir); // read back from the file, as after a restart
  assert.deepEqual(log.past("fujairah", t0 + 168 * H), { d1: 7, d7: 5 }, "the count a day before and a week before, and no line drawn from two samples");
  assert.deepEqual(log.past("fujairah", t0 + 171 * H), {}, "a sample more than 90 minutes from the hour asked about is not used");
  for (let h = 145; h <= 180; h++) { hear(7, t0 + h * H); log.take(f, t0 + h * H); }
  const p = log.past("fujairah", t0 + 180 * H);
  assert.equal(p.hist.length, 168); assert.equal(p.hist[167], 7); assert.equal(p.hist[0], null, "hours with no sample stay empty"); assert.equal(p.from, (Math.floor((t0 + 180 * H) / H) - 167) * H);
  assert.equal(p.hist.filter((v) => v !== null).length, 37); assert.ok(log.samples("shanghai") > 0, "every place is recorded, including the empty ones, so it has a past when it fills");
  hear(7, t0 + 31 * 24 * H); log.take(f, t0 + 31 * 24 * H); assert.equal(log.samples("fujairah"), 1 + 37 + 1 - 1, "samples older than 30 days are dropped");
});

test("ships can be found by name, IMO number or MMSI", async () => {
  const f = new Fleet();
  for (const [id, name, lat] of [[538006090, "FRONT ALTA", 25.2], [538006091, "ALTA", 25.3], [211000001, "ELBE HIGHWAY", 25.4], [244000002, "ALTAIR VOYAGER", 25.5]]) { f.apply(stat(id, name, 80), Date.now()); f.apply(pos(id, lat, 56.4, 5), Date.now()); }
  f.apply(stat(999000001, "ALTA NO POSITION", 80), Date.now());
  assert.deepEqual(f.find("alta").map((s) => s.name), ["ALTA", "ALTAIR VOYAGER", "FRONT ALTA"], "the exact name first, then names that start with it, then the rest; a ship never placed is left out");
  assert.deepEqual(f.find("211000001").map((s) => s.name), ["ELBE HIGHWAY"]); assert.deepEqual(f.find("al"), [], "two letters are too few"); assert.deepEqual(f.find("zzz"), []);
  const feed = new WebSocketServer({ port: 0, host: "127.0.0.1" }); await new Promise((r) => feed.on("listening", r));
  feed.on("connection", (ws) => ws.on("message", () => { ws.send(JSON.stringify(stat(538006090, "FRONT ALTA", 80))); ws.send(JSON.stringify(pos(538006090, 25.2, 56.4, 0))); }));
  const s = await boot({ AISSTREAM_API_KEY: "test-key", AISSTREAM_URL: `ws://127.0.0.1:${feed.address().port}` }, { feedOptions: { auto: false } });
  try {
    const c = s.client(); assert.equal((await c.get("/api/ships/find?q=front")).status, 401, "search is for signed-in accounts");
    await c.post("/api/auth/signup", account()); for (let i = 0; i < 60 && s.fleet.ships.size < 1; i++) await wait(50);
    assert.deepEqual((await c.get("/api/ships/find?q=front%20al")).json, { ships: [{ id: "538006090", name: "FRONT ALTA", type: "Tanker" }] });
    assert.deepEqual((await c.get("/api/ships/find?q=fr")).json, { ships: [] }); assert.equal((await c.get("/api/ships/538006090")).json.name, "FRONT ALTA", "the search address does not shadow a ship's own");
  } finally { s.close(); feed.close(); }
});
