// Cargo flights from adsb.lol: which planes count, spreading requests over the day, a 429, a refused key, and turning it off.
import test from "node:test";
import assert from "node:assert/strict";
import { startFlights, readPlane, TYPES, OPS } from "../server/flights.mjs";

const T0 = Date.UTC(2026, 11, 14, 3, 0);
const json = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, json: async () => body, headers: { get: (k) => headers[k.toLowerCase()] ?? null } });
const FDX = { hex: "A1B2C3", flight: "FDX1234 ", r: "N851FD", t: "B77L", desc: "BOEING 777-200LR", lat: 35.04, lon: -89.97, alt_baro: 34000, gs: 480.2, track: 72.5, seen_pos: 3.2, dbFlags: 0 };
const UAE = { ...FDX, hex: "896001", flight: "UAE9001", r: "A6-EFL" };          // a passenger airline's freighter: can't be told apart, left out
const LADD = { ...FDX, hex: "A00001", flight: "CKS101", dbFlags: 8 };             // owner asked to be hidden
const GROUND = { ...FDX, hex: "A00002", flight: "UPS2", alt_baro: "ground" };
const STALE = { ...FDX, hex: "A00003", flight: "GTI88", seen_pos: 900 };
const NOPOS = { hex: "A00004", flight: "CLX7", t: "B748" };

/** A stand-in for api.adsb.lol: every type answers with the same planes unless `answer` says otherwise. */
function adsb(calls, answer = () => json(200, { ac: [FDX, UAE, LADD, GROUND, STALE, NOPOS], now: T0, total: 6 })) {
  return async (url, opts) => { const u = new URL(url); calls.push({ path: u.pathname, key: opts && opts.headers && opts.headers["x-api-key"] }); return answer(u); };
}

test("only dedicated cargo airlines in the air with a recent position count as cargo flights", () => {
  const p = readPlane(FDX, T0);
  assert.equal(p.cs, "FDX1234"); assert.equal(p.op, "FDX"); assert.equal(p.hex, "a1b2c3"); assert.equal(p.alt, 34000); assert.equal(p.trk, 72.5); assert.equal(p.ts, T0 - 3200);
  for (const a of [UAE, LADD, GROUND, STALE, NOPOS, null, {}]) assert.equal(readPlane(a, T0), null);
  assert.equal(readPlane({ ...FDX, dbFlags: 1 }, T0), null, "military is left out");
  assert.equal(readPlane({ ...FDX, track: undefined, true_heading: 90 }, T0).trk, 90, "falls back to heading when there is no track");
  assert.ok(OPS.FDX[1] === "FDX" && OPS.UPS[1] === "UPS");
});

test("asks each freighter type in turn, keeps the planes by type, and sends the view the map reads", async () => {
  const calls = [], f = startFlights({ fetchFn: adsb(calls), now: () => T0, auto: false });
  for (const t of TYPES) await f.ask(t);
  assert.deepEqual(calls.map((c) => c.path), TYPES.map((t) => "/v2/type/" + t));
  assert.equal(calls[0].key, undefined, "no key header without a key");
  const v = f.view();
  assert.equal(v.on, true); assert.equal(v.planes.length, TYPES.length, "one cargo plane per type answer");
  assert.deepEqual(v.planes[0].slice(0, 8), ["a1b2c3", -89.97, 35.04, 34000, 480.2, 72.5, 3, "FDX1234"]);
  assert.match(v.credit, /adsb\.lol.*Open Database License/);
  await f.ask(TYPES[0]); assert.equal(f.view().planes.length, TYPES.length, "a new answer for a type replaces that type's planes");
  const s = f.status(); assert.equal(s.callsToday, TYPES.length + 1); assert.equal(s.perDay, 470); assert.equal(s.cycleMin, 21); assert.equal(s.key, false);
});

test("spreads the requests so the day stays under adsb.lol's limit, and a key lets it ask more often", async () => {
  const calls = []; let t = T0;
  const f = startFlights({ fetchFn: adsb(calls), now: () => t, auto: false, env: { FLIGHTS_PER_DAY: "30" } });
  for (let i = 0; i < 35; i++) await f.ask(TYPES[i % TYPES.length]);
  assert.equal(calls.length, 30, "stops at the daily budget"); assert.match(f.status().error, /Daily limit/);
  t += 864e5 + 1; await f.ask(TYPES[0]); assert.equal(calls.length, 31, "a day later it asks again");
  const k = startFlights({ fetchFn: adsb([]), auto: false, env: { ADSB_LOL_KEY: " abc " } });
  assert.equal(k.status().perDay, 950); assert.equal(k.status().key, true);
  const kc = []; const k2 = startFlights({ fetchFn: adsb(kc), auto: false, env: { ADSB_LOL_KEY: "abc" } }); await k2.ask("B748"); assert.equal(kc[0].key, "abc");
});

test("a 429 pauses for adsb.lol's Retry-After and keeps the planes it had", async () => {
  const calls = []; let t = T0, limited = false;
  const f = startFlights({ fetchFn: adsb(calls, () => (limited ? json(429, {}, { "retry-after": "1200" }) : json(200, { ac: [FDX], now: t }))), now: () => t, auto: false, firstGapMs: 0 });
  await f.ask("B77L"); limited = true;
  await f.tick(); f.stop();
  assert.match(f.status().error, /too many requests.*20 minutes/);
  assert.equal(f.view().planes.length, 1, "the planes already held stay");
  const before = calls.length; await f.tick(); f.stop(); assert.equal(calls.length, before, "no request while it waits");
});

test("a refused key says so, a bad answer says so, and FLIGHTS=off turns the layer off", async () => {
  const f = startFlights({ fetchFn: adsb([], () => json(401, {})), auto: false, env: { ADSB_LOL_KEY: "bad" } });
  await f.ask("B748"); assert.match(f.status().error, /refused the key in ADSB_LOL_KEY/);
  const g = startFlights({ fetchFn: async () => { throw new Error("socket hang up"); }, auto: false });
  await g.ask("B748"); assert.match(g.status().error, /did not answer: socket hang up/);
  const calls = [], off = startFlights({ fetchFn: adsb(calls), auto: true, env: { FLIGHTS: "off" } });
  assert.equal(off.on, false); assert.deepEqual(off.view(), { on: false, planes: [] }); assert.equal(off.status().on, false); off.stop();
  await new Promise((r) => setTimeout(r, 20)); assert.equal(calls.length, 0);
});
