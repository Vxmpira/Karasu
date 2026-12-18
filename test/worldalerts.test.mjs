// #world-alerts, with stand-in feeds, store and fetch. No server, no library, nothing sent.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { buildDigest, instantEvents, introEmbed, placesFrom, nearest, stateShapes, stateAt, startWorldAlerts, km } from "../server/worldalerts.mjs";

const HOOK = "https://discord.com/api/webhooks/123456/abc-DEF_9";
const box = { window: {} }; vm.runInNewContext(fs.readFileSync(new URL("../web/app/data.js", import.meta.url), "utf8"), box);
const POINTS = box.window.KARASU.points;
const SHAPES = stateShapes(JSON.parse(fs.readFileSync(new URL("../web/app/states.json", import.meta.url), "utf8")));
const PLACES = placesFrom(POINTS, SHAPES);
const T = Date.UTC(2026, 11, 18, 13, 30); // Dec 18th 2026, 8:30 AM in New York

const detail = () => ({
  quakes: { list: [
    { id: "q1", mag: 6.1, place: "60 km S of Panama City, Panama", t: T - 5 * 3600_000, ll: [-79.6, 8.5], depth: 15, tsunami: false },
    { id: "q2", mag: 5.7, place: "Rat Islands, Aleutian Islands, Alaska", t: T - 10 * 3600_000, ll: [178.2, 52.35], depth: 146, tsunami: true },
    { id: "q3", mag: 4.6, place: "far at sea", t: T - 3 * 3600_000, ll: [-30, -50], depth: 10 },
    { id: "old", mag: 7.0, place: "last week", t: T - 5 * 86400_000, ll: [-79.6, 8.5], depth: 10 },
  ] },
  alerts: { by: { TX: [{ event: "Hard Freeze Warning", n: 3, zones: 41, ends: T + 20 * 3600_000, sev: 2 }], MN: [{ event: "Winter Storm Warning", n: 1, zones: 6, ends: T + 9 * 3600_000, sev: 2 }] } },
  sanctions: { added: [{ on: "2026-12-17", name: "OCEAN STAR", type: "vessel", program: "IRAN-EO13902" }, { on: "2026-12-17", name: "ACME TRADING LLC", type: "entity", program: "IRAN-EO13902" }] },
});

test("the map's state shapes put Karasu places in the right state", () => {
  assert.equal(stateAt(SHAPES, [-95, 29.75]), "TX", "Houston Ship Channel");
  assert.equal(stateAt(SHAPES, [-99.9, 41.6]), "NE", "Nebraska feedyards");
  assert.equal(stateAt(SHAPES, [32.5, 30]), "", "Suez is in no US state");
  assert.ok(PLACES.find((p) => p.id === "houstonship").syms.includes("XOM"));
  assert.ok(Math.abs(km([0, 0], [1, 0]) - 111.2) < 0.5);
});

test("an earthquake names the nearest Karasu place and its tickers, or says there is none", () => {
  const n = nearest(PLACES, [-79.6, 8.5], 300); assert.equal(n.name, "Panama Canal"); assert.ok(n.syms.includes("CSX"));
  assert.equal(nearest(PLACES, [178.2, 52.35], 300), null);
});

test("the digest carries quakes, weather, passages and sanctions, and nothing older than a day", () => {
  const passages = [{ id: "portsaid", name: "Port Said, the north end of the Suez Canal", kind: "passage", ll: [32.3, 31.26], n: 52, stopped: 14 }];
  const d = buildDigest({ detail: detail(), passages, prevStopped: { portsaid: 6 }, places: PLACES, now: T, home: "https://k.test/", shipsLive: true });
  const text = JSON.stringify(d.embed);
  assert.equal(d.quiet, false); assert.equal(d.embed.url, "https://k.test/see?ref=world-alerts");
  assert.match(text, /M6\.1\*\*, 60 km S of Panama City/); assert.match(text, /Near: Panama Canal/); assert.match(text, /Touches: [^"]*CSX/);
  assert.match(text, /Rat Islands[^"]*No Karasu port or plant within 300 km/); assert.match(text, /Tsunami message issued/);
  assert.ok(!text.includes("last week"), "a quake from last week is left out");
  assert.match(text, /Hard Freeze Warning\*\* in Texas, 41 zones/); assert.match(text, /Houston Ship Channel/);
  assert.match(text, /14 of 52 ships stopped, up from 6 a day ago/); assert.match(text, /Touches: [^"]*ZIM/);
  assert.match(text, /2 names added\*\*, 1 ship among them/); assert.match(text, /OCEAN STAR/);
  assert.deepEqual(d.stopped, { portsaid: 14 }); assert.equal(d.adds.length, 2);
  for (const f of d.embed.fields) { assert.ok(f.value.length <= 1024); assert.ok(f.name.length <= 256); }
  assert.ok(!/\u2014/.test(text), "no em dashes");
});

test("sanctions already posted are not posted again, and a dead ship feed never reads as a jam", () => {
  const passages = [{ id: "portsaid", name: "Port Said", kind: "passage", ll: [32.3, 31.26], n: 52, stopped: 14 }];
  const seen = new Set(["2026-12-17|OCEAN STAR", "2026-12-17|ACME TRADING LLC"]);
  const d = buildDigest({ detail: { sanctions: detail().sanctions }, passages, seenAdds: seen, places: PLACES, now: T, shipsLive: false });
  assert.equal(d.quiet, true); assert.match(d.embed.description, /A quiet day/);
});

test("instant posts: a strong quake near a tied place and a hurricane warning where Karasu has places, nothing else", () => {
  const det = detail(); det.quakes.list.push({ id: "big", mag: 6.8, place: "near Houston", t: T - 3600_000, ll: [-95.2, 29.4], depth: 10 });
  det.alerts.by.TX = [...det.alerts.by.TX, { event: "Hurricane Warning", n: 2, zones: 9, ends: T + 30 * 3600_000, sev: 3 }];
  const keys = instantEvents({ detail: det, places: PLACES, now: T }).map((e) => e.key);
  assert.ok(keys.includes("quake:big")); assert.ok(keys.some((k) => k.startsWith("wx:TX:Hurricane Warning")));
  assert.ok(!keys.includes("quake:q1"), "a 6.1 is a digest line, not an instant post");
});

test("off unless switched on with a real Discord webhook; posts one digest a day, can never ping, and never logs the address", async () => {
  const store = { data: {}, save() {} }, calls = [], logs = [];
  const fetchFn = async (url, o) => { calls.push([url, JSON.parse(o.body)]); return { ok: true, status: 204 }; };
  const feeds = { series: () => ({ detail: detail() }), kept: () => null };
  const off = startWorldAlerts({ env: { WORLD_ALERTS_ON: "1", WORLD_ALERTS_WEBHOOK_URL: "https://evil.test/api/webhooks/1/x" }, store, feeds, points: () => POINTS, log: (m) => logs.push(m), auto: false, fetchFn, now: () => T });
  assert.equal(off.on, false); assert.equal((await off.post()).ok, false); assert.equal(calls.length, 0); assert.ok(!logs.join(" ").includes("evil.test"));
  const w = startWorldAlerts({ env: { WORLD_ALERTS_ON: "1", WORLD_ALERTS_WEBHOOK_URL: HOOK }, store, feeds, points: () => POINTS, home: "https://k.test", log() {}, auto: false, fetchFn, now: () => T });
  assert.equal(w.on, true); assert.ok(w.preview().embed.fields.length >= 2);
  assert.equal((await w.post({ t: T })).ok, true); assert.equal(calls[0][0], HOOK);
  assert.deepEqual(calls[0][1].allowed_mentions, { parse: [] }); assert.equal(calls[0][1].embeds.length, 1);
  assert.equal((await w.post({ t: T + 3600_000 })).ok, false, "not twice the same day");
  const next = await w.post({ t: T + 86400_000 }); assert.equal(next.ok, true);
  assert.ok(!JSON.stringify(calls[1][1]).includes("OCEAN STAR"), "the next day does not repeat the sanctions already posted");
});

test("the first instant pass only remembers what is already in force; a new event after it is posted once", async () => {
  const store = { data: {}, save() {} }, calls = [];
  const det = detail(); det.quakes.list.push({ id: "big", mag: 6.8, place: "near Houston", t: T - 3600_000, ll: [-95.2, 29.4], depth: 10 });
  const feeds = { series: () => ({ detail: det }), kept: () => null };
  const w = startWorldAlerts({ env: { WORLD_ALERTS_ON: "1", WORLD_ALERTS_WEBHOOK_URL: HOOK }, store, feeds, points: () => POINTS, log() {}, auto: false, fetchFn: async (u, o) => { calls.push(JSON.parse(o.body)); return { ok: true }; }, now: () => T });
  assert.deepEqual(await w.instant(T), []); assert.equal(calls.length, 0);
  det.quakes.list.push({ id: "big2", mag: 6.9, place: "off Savannah", t: T, ll: [-80.8, 31.9], depth: 10 });
  assert.deepEqual(await w.instant(T + 600_000), ["quake:big2"]); assert.equal(calls.length, 1);
  assert.deepEqual(await w.instant(T + 1200_000), []); assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].allowed_mentions, { parse: [] });
});

test("a failed post is recorded without the webhook address", async () => {
  const store = { data: {}, save() {} };
  const w = startWorldAlerts({ env: { WORLD_ALERTS_ON: "1", WORLD_ALERTS_WEBHOOK_URL: HOOK }, store, feeds: { series: () => ({ detail: {} }) }, points: () => POINTS, log() {}, auto: false, fetchFn: async () => { throw new Error("connect failed for " + HOOK); }, now: () => T });
  const r = await w.post({ t: T }); assert.equal(r.ok, false); assert.ok(!r.reason.includes(HOOK)); assert.ok(!JSON.stringify(store.data).includes(HOOK));
});

test("the intro posts once; a failed intro is tried again on the next start; WORLD_ALERTS_INTRO=0 skips it", async () => {
  const store = { data: {}, save() {} }, calls = [];
  let fail = true;
  const fetchFn = async (u, o) => { calls.push(JSON.parse(o.body)); if (fail) throw new Error("down " + u); return { ok: true }; };
  const make = (env = {}) => startWorldAlerts({ env: { WORLD_ALERTS_ON: "1", WORLD_ALERTS_WEBHOOK_URL: HOOK, ...env }, store, feeds: { series: () => ({ detail: {} }) }, points: () => POINTS, home: "https://k.test/", log() {}, auto: false, fetchFn, now: () => T });
  assert.equal((await make({ WORLD_ALERTS_INTRO: "0" }).intro()).ok, false); assert.equal(calls.length, 0);
  const r1 = await make().intro(); assert.equal(r1.ok, false); assert.ok(!r1.reason.includes(HOOK)); assert.equal(store.data.worldAlerts.introDone, false);
  fail = false;
  assert.equal((await make().intro()).ok, true);
  assert.equal((await make().intro()).ok, false, "not twice");
  assert.equal(calls.length, 2);
  const e = calls[1].embeds[0]; assert.deepEqual(calls[1].allowed_mentions, { parse: [] });
  assert.equal(e.title, "KARASU // WORLD ALERTS"); assert.equal(e.fields[1].value, "[Create account](https://k.test/signup)"); assert.equal(e.image.url, "https://k.test/img/og.jpg");
  assert.ok(e.description.length <= 4096); assert.ok(!JSON.stringify(introEmbed()).includes("—"));
  assert.ok(introEmbed().url.startsWith("https://karasu.blackcrownvxj.com/see"));
});
