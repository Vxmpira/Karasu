// The weekly email and watchlist alerts with a stand-in mailer and store. No server and no library.
import test from "node:test";
import assert from "node:assert/strict";
import { startDigest } from "../server/digest.mjs";

const fakeStore = (users) => ({ data: { users: Object.fromEntries(users.map((u) => [u.id, u])) }, save() {} });
const fakeMail = () => { const sent = []; return { on: true, sent, send: async (m) => { sent.push(m); return { ok: true }; } }; };
const T = Date.UTC(2026, 11, 14, 13); // Monday Dec 14th 2026, 8 AM in New York

test("the weekly email goes once a week to verified accounts that want it, with a working unsubscribe", async () => {
  const users = [{ id: "a", email: "a@x.test", name: "Ann Lee", plan: "free", verified: true }, { id: "b", email: "b@x.test", plan: "paid", verified: true, digest: false }, { id: "c", email: "c@x.test", plan: "free", verified: false }];
  const store = fakeStore(users), mail = fakeMail();
  const rows = () => [["Dec 11th", "goods", "Port of Savannah handles a record month", "bull", "", "savannah"], ["Oct 2nd", "energy", "An old entry", "flat", "", "x"]];
  const d = startDigest({ env: {}, store, mail, rows, points: () => [], fleet: null, home: "https://k.test", log() {}, auto: false, now: () => T });
  const r = await d.sendDigest({ t: T }); assert.deepEqual([r.sent, r.entries], [1, 1]);
  assert.equal(mail.sent[0].to, "a@x.test"); assert.match(mail.sent[0].text, /^Hi Ann,/); assert.match(mail.sent[0].text, /Port of Savannah/); assert.ok(!/An old entry/.test(mail.sent[0].text));
  assert.match(mail.sent[0].headers["List-Unsubscribe"], /^<https:\/\/k\.test\/api\/digest\/unsubscribe\?u=a&t=[0-9a-f]{32}>$/);
  assert.equal((await d.sendDigest({ t: T + 3600_000 })).sent, 0, "not twice in a week");
  const link = new URL(mail.sent[0].headers["List-Unsubscribe"].slice(1, -1));
  assert.equal(d.unsubscribe("a", "0".repeat(32)), null, "a made-up token does nothing");
  assert.ok(d.unsubscribe("a", link.searchParams.get("t"))); assert.equal(users[0].digest, false);
  assert.ok(!/\u2014|\u2013/.test(mail.sent[0].text));
});

test("watchlist alerts: paid only, the first run learns, then new entries and ship moves are mailed, at most hourly", async () => {
  const users = [{ id: "p", email: "p@x.test", plan: "paid", watch: { tickers: ["WMT"], points: [], ships: ["111"] } }, { id: "f", email: "f@x.test", plan: "free", watch: { tickers: ["WMT"], points: [], ships: [] } }];
  const store = fakeStore(users), mail = fakeMail(); let feed = [["Nov 19th", "goods", "Walmart lifts its outlook", "bull", "", "bentonville"]];
  const ship = { id: "111", name: "FRONT ALTA", sog: 12, dest: "ROTTERDAM" };
  const d = startDigest({ env: {}, store, mail, rows: () => feed, points: () => [{ id: "bentonville", tied: [["WMT", "+", ""]] }, { id: "suez", tied: [["ZIM", "-", ""]] }], fleet: { get: (id) => (id === "111" ? ship : null) }, home: "https://k.test", log() {}, auto: false });
  assert.equal((await d.checkAlerts({ t: T })).sent, 0, "the first run sends nothing");
  feed = [["Dec 14th", "goods", "Walmart opens a new import hub", "bull", "", "bentonville"], ["Dec 14th", "goods", "Suez traffic rises", "bull", "", "suez"], ...feed];
  ship.sog = 0;
  assert.equal((await d.checkAlerts({ t: T + 60_000 })).sent, 1);
  assert.equal(mail.sent.length, 1); assert.equal(mail.sent[0].to, "p@x.test"); assert.match(mail.sent[0].text, /Walmart opens a new import hub/); assert.ok(!/Suez/.test(mail.sent[0].text));
  ship.dest = "SINGAPORE"; ship.sog = 10;
  assert.equal((await d.checkAlerts({ t: T + 120_000 })).sent, 0, "held inside the hour");
  assert.equal((await d.checkAlerts({ t: T + 3700_000 })).sent, 1); assert.match(mail.sent[1].text, /FRONT ALTA is moving again and now gives its destination as SINGAPORE/);
});
