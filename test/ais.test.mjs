import test from "node:test";
import assert from "node:assert/strict";
import { WebSocketServer } from "ws";
import { boot, wait, account } from "./helpers.mjs";

test("without a key the ship route says so and nothing connects", async () => {
  const s = await boot({}); const c = s.client(); await c.post("/api/auth/signup", account());
  const r = await c.get("/api/ships?bbox=-180,-85,180,85");
  assert.equal(r.json.live, false); assert.match(r.json.reason, /key/); assert.equal(s.ais.connects, 0);
  assert.equal((await c.get("/api/apis")).json.set.aisstream, false);
  s.close();
});

test("with a key the server subscribes, tracks ships from the stream, and serves them", async () => {
  const feed = new WebSocketServer({ port: 0, perMessageDeflate: true }); let sub = null;
  await new Promise((r) => feed.on("listening", r));
  feed.on("connection", (ws) => ws.on("message", (m) => {
    sub = JSON.parse(m.toString());
    ws.send(JSON.stringify({ MessageType: "SubscriptionConfirmation", Message: { CompressionEnabled: true } }));
    ws.send(JSON.stringify({ MessageType: "PositionReport", MetaData: { MMSI: 538006090, ShipName: "FRONT ALTA", Latitude: 25.2, Longitude: 56.4 }, Message: { PositionReport: { UserID: 538006090, Latitude: 25.2, Longitude: 56.4, Sog: 0, Cog: 90, TrueHeading: 511, NavigationalStatus: 1 } } }));
    ws.send(JSON.stringify({ MessageType: "ShipStaticData", MetaData: { MMSI: 538006090 }, Message: { ShipStaticData: { UserID: 538006090, Name: "FRONT ALTA", Type: 80, Destination: "FUJAIRAH", MaximumStaticDraught: 11.4, Dimension: { A: 200, B: 133, C: 30, D: 30 } } } }));
    ws.send(JSON.stringify({ MessageType: "PositionReport", MetaData: { MMSI: 211000001 }, Message: { PositionReport: { UserID: 211000001, Latitude: 25.25, Longitude: 56.45, Sog: 11, Cog: 300, TrueHeading: 300, NavigationalStatus: 0 } } }));
  }));
  const s = await boot({ AISSTREAM_API_KEY: "test-key", AISSTREAM_URL: `ws://127.0.0.1:${feed.address().port}` });
  const c = s.client(); await c.post("/api/auth/signup", account());
  for (let i = 0; i < 40 && !s.ais.live; i++) await wait(50);
  assert.equal(sub.APIKey, "test-key"); assert.deepEqual(sub.BoundingBoxes, [[[-90, -180], [90, 180]]]); assert.deepEqual(sub.FilterMessageTypes, ["PositionReport", "ShipStaticData"]);
  await wait(100);
  const gulf = await c.get("/api/ships?bbox=50,20,60,30");
  assert.equal(gulf.json.live, true); assert.equal(gulf.json.ships.length, 2);
  const t = gulf.json.ships[0];
  assert.deepEqual([t.id, t.name, t.type, t.dest, t.draught, t.len, t.sog, t.nav, t.flag], ["538006090", "FRONT ALTA", "Tanker", "FUJAIRAH", 11.4, 333, 0, 1, "Marshall Islands"]);
  assert.equal((await c.get("/api/ships?bbox=-10,40,10,60")).json.ships.length, 0);
  assert.equal((await c.get("/api/ships/538006090")).json.name, "FRONT ALTA");
  assert.equal((await c.get("/api/ships/111111111")).status, 404);
  const near = (await c.get("/api/ships/near?lat=25.2&lon=56.4&km=80")).json;
  assert.deepEqual([near.tanker.n, near.tanker.stopped, near.other.n, near.other.stopped, near.longest[0].name], [1, 1, 1, 0, "FRONT ALTA"]);
  assert.equal((await c.get("/api/ships/near?lat=51&lon=4")).json.tanker.n, 0);
  assert.equal((await c.get("/api/apis")).json.set.aisstream, true);
  for (const ws of feed.clients) ws.terminate(); feed.close(); s.close();
});

// ---- the feed drops: only real positions are ever served, and the server says which state it is in ----
const POS = (mmsi, name, lat, lon, sog) => JSON.stringify({ MessageType: "PositionReport", MetaData: { MMSI: mmsi, ShipName: name, Latitude: lat, Longitude: lon }, Message: { PositionReport: { UserID: mmsi, Latitude: lat, Longitude: lon, Sog: sog, Cog: 300, TrueHeading: 300, NavigationalStatus: sog ? 0 : 1 } } });
const STATIC = (mmsi, name, type) => JSON.stringify({ MessageType: "ShipStaticData", MetaData: { MMSI: mmsi }, Message: { ShipStaticData: { UserID: mmsi, Name: name, Type: type, Destination: "FUJAIRAH" } } });
const quick = { quietMs: 150, watchEvery: 30, firstDelay: 60, maxDelay: 200, steadyMs: 50 };
const until = async (fn, tries = 200) => { for (let i = 0; i < tries && !fn(); i++) await wait(25); return fn(); };
/** Runs a test body with a list of things to shut, and shuts them whether the body passes or throws. A failed test must not leave a server open. */
const tidy = (body) => async () => { const open = []; try { await body(open); } finally { for (const shut of open.reverse()) { try { shut(); } catch { /* already shut */ } } } };
async function fakeFeed(open, onSub) {
  const feed = new WebSocketServer({ port: 0, host: "127.0.0.1" }); await new Promise((r) => feed.on("listening", r));
  feed.on("connection", (ws) => ws.on("message", () => onSub(ws)));
  feed.gone = () => { for (const ws of feed.clients) ws.terminate(); feed.close(); }; open.push(feed.gone);
  return feed;
}
async function ship(open, feed, env = {}, ais = quick) {
  const s = await boot({ AISSTREAM_API_KEY: "test-key", AISSTREAM_URL: `ws://127.0.0.1:${feed.address().port}`, ...env }, { feedOptions: { auto: false, ais } });
  open.push(s.close); const c = s.client(); await c.post("/api/auth/signup", account()); return { s, c };
}

test("when the feed drops, every ship stays where it last reported, served as held with its time", tidy(async (open) => {
  const feed = await fakeFeed(open, (ws) => { ws.send(POS(538006090, "FRONT ALTA", 25.2, 56.4, 0)); ws.send(STATIC(538006090, "FRONT ALTA", 80)); ws.send(POS(211000001, "ELBE", 25.25, 56.45, 11)); });
  const { s, c } = await ship(open, feed);
  assert.ok(await until(() => s.ais.live && s.fleet.ships.size === 2));
  assert.equal((await c.get("/api/ships?bbox=50,20,60,30")).json.live, true);
  const before = Date.now();
  feed.gone(); // the provider goes away and stays away
  assert.ok(await until(() => !s.ais.live));
  const held = (await c.get("/api/ships?bbox=50,20,60,30")).json;
  assert.equal(held.live, false); assert.equal(held.held, true);
  assert.deepEqual(held.ships.map((x) => x.name).sort(), ["ELBE", "FRONT ALTA"]);                          // the same two real ships, nothing added
  assert.ok(held.at <= before && held.at > before - 5000); assert.equal(held.until, held.at + 72 * 60 * 60_000); // as long as a ship is remembered
  const near = (await c.get("/api/ships/near?lat=25.2&lon=56.4&km=80")).json;
  assert.deepEqual([near.live, near.held, near.at, near.tanker.n, near.other.n], [false, true, held.at, 1, 1]);
  assert.equal((await c.get("/api/health")).json.ships.view, "held");
  const st = s.ais.status();
  assert.equal(st.drops24, 1); assert.equal(st.live, false); assert.ok(st.downSince >= before - 50); assert.match(st.why, /provider/);

  // with the hold set to nothing, a dropped feed means no ships at all
  const feed2 = await fakeFeed(open, (ws) => ws.send(POS(538006090, "FRONT ALTA", 25.2, 56.4, 0)));
  const two = await ship(open, feed2, { SHIP_HOLD_MINUTES: "0" });
  assert.ok(await until(() => two.s.ais.live));
  feed2.gone();
  assert.ok(await until(() => !two.s.ais.live)); await wait(5);
  const off = (await two.c.get("/api/ships?bbox=50,20,60,30")).json;
  assert.equal(off.live, false); assert.equal(off.held, undefined); assert.equal(off.ships, undefined); assert.ok(off.lastAt > 0);
  assert.deepEqual((await two.c.get("/api/ships/near?lat=25.2&lon=56.4&km=80")).json, { live: false, off: true });
  assert.equal((await two.c.get("/api/health")).json.ships.view, "off");
}));

test("a provider that connects and says nothing is dropped and tried again, and one that stops mid-stream too", tidy(async (open) => {
  let subs = 0;
  const feed = await fakeFeed(open, (ws) => { subs++; if (subs === 3) ws.send(POS(538006090, "FRONT ALTA", 25.2, 56.4, 0)); }); // silent twice, then one position and silence again
  const { s } = await ship(open, feed);
  assert.ok(await until(() => s.ais.connects >= 2), "the silent connection was replaced");
  assert.equal(s.ais.live, false); assert.match(s.ais.why, /sent no positions/); assert.equal(s.fleet.ships.size, 0);
  assert.ok(await until(() => s.ais.live), "it comes back by itself once the provider sends");
  assert.equal(s.ais.why, null);
  assert.ok(await until(() => !s.ais.live && /stopped sending/.test(s.ais.why || "")), "a stream that goes quiet is not called live");
  assert.equal(s.ais.status().drops24, 1);
}));

test("a provider that refuses new connections is given more room before the next try", tidy(async (open) => {
  const http = await import("node:http");
  let hits = 0; const srv = http.createServer((req, res) => { hits++; res.writeHead(429); res.end(); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r)); open.push(() => { srv.closeAllConnections(); srv.close(); });
  const { s } = await ship(open, { address: () => srv.address() }, {}, { ...quick, limitedDelay: 5000 });
  assert.ok(await until(() => /limiting/.test(s.ais.why || "")));
  assert.ok(s.ais.status().retryAt - Date.now() > 4000, "the next try is seconds away at the least, not at once");
  await wait(400); assert.equal(hits, 1); assert.equal(s.ais.connects, 1);
}));

test("the ship picture survives a restart: every ship comes back where it was last heard, even with the provider still away", tidy(async (open) => {
  const fs = await import("node:fs"); const os = await import("node:os"); const path = await import("node:path");
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "karasu-fleet-"));
  const feed = await fakeFeed(open, (ws) => { ws.send(POS(538006090, "FRONT ALTA", 25.2, 56.4, 0)); ws.send(STATIC(538006090, "FRONT ALTA", 80)); ws.send(POS(211000001, "ELBE", 25.25, 56.45, 11)); });
  const env = { AISSTREAM_API_KEY: "test-key", AISSTREAM_URL: `ws://127.0.0.1:${feed.address().port}` };
  const one = await boot(env, { dataDir, feedOptions: { auto: false, ais: quick } }); open.push(one.close);
  const c1 = one.client(); await c1.post("/api/auth/signup", account());
  assert.ok(await until(() => one.ais.live && one.fleet.ships.size === 2));
  const was = (await c1.get("/api/ships?bbox=50,20,60,30")).json.ships;
  feed.gone();                                                      // the provider goes away...
  assert.ok(await until(() => fs.existsSync(path.join(dataDir, "fleet.json"))), "the picture is saved the moment the feed drops");
  one.close();                                                      // ...and then the server restarts

  const two = await boot(env, { dataDir, feedOptions: { auto: false, ais: quick } }); open.push(two.close);
  const c2 = two.client(); await c2.post("/api/auth/signup", account(2));
  assert.equal(two.ais.live, false); assert.equal(two.fleet.ships.size, 2);
  const now = (await c2.get("/api/ships?bbox=50,20,60,30")).json;
  assert.equal(now.live, false); assert.equal(now.held, true);
  assert.deepEqual(now.ships, was);                                 // the same ships, the same positions, the same times: nothing moved, nothing invented
  assert.equal((await c2.get("/api/ships/538006090")).json.dest, "FUJAIRAH");
  // a saved picture that is too old, or not ours, puts nothing back
  const { Fleet } = await import("../server/fleet.mjs");
  const old = new Fleet(); assert.equal(old.load(JSON.parse(fs.readFileSync(path.join(dataDir, "fleet.json"), "utf8")), Date.now() + 73 * 3_600_000), 0);
  assert.equal(new Fleet().load({ v: 1, ships: [{ id: "not-a-ship", ts: Date.now(), lat: 1, lon: 1 }, { id: "538006090", ts: Date.now(), lat: "x", lon: 1 }, null] }), 0);
  assert.equal(new Fleet().load({ ships: was }), 0);
}));

test("time the feed was away is recorded, so ships are not called silent for hours nobody was listening", async () => {
  const { Fleet } = await import("../server/fleet.mjs");
  const f = new Fleet(), t0 = Date.UTC(2026, 11, 1, 6, 0, 0), msg = (mmsi) => JSON.parse(POS(mmsi, "X", 25.2, 56.4, 0));
  f.apply(msg(538006090), t0); f.apply(msg(211000001), t0 + 30_000);            // half a minute apart: an ordinary pause
  assert.deepEqual(f.gaps, []);
  f.apply(msg(211000001), t0 + 30_000 + 7 * 3_600_000);                          // seven hours of nothing at all: the feed was away
  assert.deepEqual(f.gaps, [[t0 + 30_000, t0 + 30_000 + 7 * 3_600_000]]);
  const back = new Fleet(); back.load(f.dump(), t0 + 8 * 3_600_000);
  assert.deepEqual(back.gaps, f.gaps); assert.equal(back.lastAt, f.lastAt); assert.equal(back.ships.size, 2);
  back.prune(t0 + 78 * 3_600_000); assert.equal(back.ships.size, 1); assert.equal(back.gaps.length, 1); // the ship not heard since 6:00 is past the drop window, the other is not
  back.prune(t0 + 80 * 3_600_000); assert.equal(back.ships.size, 0); assert.deepEqual(back.gaps, []);  // and old outages are forgotten with them
});
