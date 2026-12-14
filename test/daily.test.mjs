// The once-a-day post to a Discord channel, with a stand-in fetch and store. No server, no library, nothing sent.
import test from "node:test";
import assert from "node:assert/strict";
import { startDaily } from "../server/daily.mjs";

const HOOK = "https://discord.com/api/webhooks/123456/abc-DEF_9";
const pts = () => [{ id: "suez", name: "Suez Canal", hot: true, when: "Nov 20th", what: "Transits down on the month", src: "Suez Canal Authority" }, { id: "quiet", name: "Quiet", hot: false, what: "x" }];
const T = Date.UTC(2026, 11, 14, 15); // Dec 14th 2026, 10 AM in New York

test("off unless switched on with a real Discord webhook, and never posts the webhook address anywhere", async () => {
  const store = { data: { users: {} }, save() {} }, calls = [], logs = [];
  const fetchFn = async (url, o) => { calls.push([url, o]); return { ok: true, status: 204 }; };
  const off = startDaily({ env: {}, store, points: pts, home: "https://k.test", log: (m) => logs.push(m), auto: false, fetchFn, now: () => T });
  assert.equal(off.on, false); assert.equal((await off.post()).reason, "off"); assert.equal(calls.length, 0);
  const bad = startDaily({ env: { DAILY_POST_ON: "1", DAILY_WEBHOOK_URL: "https://evil.test/api/webhooks/1/x" }, store, points: pts, log: (m) => logs.push(m), auto: false, fetchFn, now: () => T });
  assert.equal(bad.on, false); assert.equal(calls.length, 0);
  assert.ok(!logs.join(" ").includes("evil.test"), "the address is never logged");
});

test("posts one data point a day, the facts and a link, and not twice on the same day", async () => {
  const store = { data: { users: {} }, save() {} }, calls = [];
  const fetchFn = async (url, o) => { calls.push([url, JSON.parse(o.body)]); return { ok: true, status: 204 }; };
  const d = startDaily({ env: { DAILY_POST_ON: "1", DAILY_WEBHOOK_URL: HOOK }, store, points: pts, home: "https://k.test/", log() {}, auto: false, fetchFn, now: () => T });
  assert.equal(d.on, true);
  const r = await d.post({ t: T }); assert.equal(r.ok, true); assert.equal(r.id, "suez");
  assert.equal(calls[0][0], HOOK); assert.match(calls[0][1].content, /\*\*Suez Canal\*\*/); assert.match(calls[0][1].content, /https:\/\/k\.test\/see\?p=suez&ref=discord/);
  assert.deepEqual(calls[0][1].allowed_mentions, { parse: [] }, "it can never ping @everyone");
  assert.equal((await d.post({ t: T + 3600_000 })).ok, false); assert.equal(calls.length, 1);
  assert.equal((await d.post({ t: T + 86400_000 })).ok, true); assert.equal(calls.length, 2);
});

test("a failed post is recorded without the webhook address", async () => {
  const store = { data: { users: {} }, save() {} };
  const fetchFn = async () => { throw new Error("connect failed for " + HOOK); };
  const d = startDaily({ env: { DAILY_POST_ON: "1", DAILY_WEBHOOK_URL: HOOK }, store, points: pts, log() {}, auto: false, fetchFn, now: () => T });
  const r = await d.post({ t: T }); assert.equal(r.ok, false); assert.ok(!r.reason.includes(HOOK)); assert.ok(!JSON.stringify(store.data).includes(HOOK));
});
