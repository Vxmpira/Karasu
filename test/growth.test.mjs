// The growth rules on their own. No server and no library, so these run with plain `node --test`.
import test from "node:test";
import assert from "node:assert/strict";
import { whenValue, newest, publicStats, weekKey, unlock, sign, signedOk, wantsDigest, digestText, watchHits, shipNews, seedWatch, foundingLeft, pickDaily, dailyPost, movePct, candidates } from "../server/growth.mjs";

const NOW = Date.UTC(2026, 11, 14, 15); // Dec 14th, 2026

test("dates read the way the map writes them, and the newest entry wins whatever the order", () => {
  assert.equal(whenValue("Nov 20th", NOW), Date.UTC(2026, 10, 20));
  assert.equal(whenValue("Dec 30th", NOW), Date.UTC(2025, 11, 30), "a day later this year than today is last year's");
  assert.ok(whenValue("Sep 2026", NOW) > whenValue("Sep 18th", NOW) - 40 * 864e5);
  assert.ok(whenValue("Late 2025", NOW) < whenValue("Jan 5th", NOW));
  assert.equal(whenValue("soon", NOW), -Infinity);
  const feed = [["Oct 22nd", "goods", "b"], ["Nov 20th", "livestock", "a"], ["Late 2025", "livestock", "c"]];
  assert.equal(newest(feed, NOW)[2], "a");
});

test("the public numbers carry nothing about accounts", () => {
  const st = publicStats({ info: { points: 43, sources: 31, feedRows: [["Nov 20th", "livestock", "Feedyards", "bull", "", "ne"]] }, ships: { view: "live", tracked: 45315 }, liveFeeds: ["cftc", "ships"], companies: 5287 });
  assert.deepEqual(st, { points: 43, companies: 5287, sources: 31, feeds: 2, ships: { tracked: 45315, live: true }, latest: { when: "Nov 20th", desk: "livestock", text: "Feedyards", id: "ne" } });
  assert.ok(!/account|user|email/i.test(JSON.stringify(st)));
  assert.equal(publicStats({ info: { points: 1, sources: 1, feedRows: [] }, ships: { view: "off", tracked: 0 }, liveFeeds: [], companies: 0 }).ships, null);
});

test("a free account opens three different reads a week, and a read it opened stays open", () => {
  const u = {};
  assert.equal(weekKey(NOW), "2026-W51");
  assert.deepEqual([unlock(u, "la", { now: NOW }).left, unlock(u, "la", { now: NOW }).left, unlock(u, "hii", { now: NOW }).left, unlock(u, "suez", { now: NOW }).left], [2, 2, 1, 0]);
  assert.equal(unlock(u, "groton", { now: NOW }).ok, false);
  assert.equal(unlock(u, "hii", { now: NOW }).ok, true, "one already opened this week opens again");
  assert.equal(unlock(u, "groton", { now: NOW + 7 * 864e5 }).ok, true, "a new week starts a new count");
  assert.equal(unlock({}, "x", { now: NOW, paid: true }).left, null);
});

test("the unsubscribe link names one account and cannot be guessed", () => {
  const t = sign("server-secret", "abc");
  assert.ok(signedOk("server-secret", "abc", t)); assert.ok(!signedOk("server-secret", "abd", t)); assert.ok(!signedOk("other", "abc", t)); assert.ok(!signedOk("", "abc", t)); assert.ok(!signedOk("server-secret", "abc", "zz"));
  assert.equal(wantsDigest({ verified: true }), true); assert.equal(wantsDigest({ verified: false }), false); assert.equal(wantsDigest({ verified: true, digest: false }), false);
  assert.equal(wantsDigest({}, { needVerified: false, byDefault: false }), false);
});

test("the weekly email lists the week's entries, keeps the unsubscribe link, and gives no advice", () => {
  const m = digestText({ name: "Robin Lee", entries: [["Nov 20th", "livestock", "Feedyards take in the fewest cattle", "bull", "", "ne"]], paid: false, home: "https://k.test", unsubscribe: "https://k.test/u", ships: 45315, feeds: 21, week: "2026-W51" });
  assert.match(m.subject, /^What the crow saw: Feedyards/); assert.match(m.text, /^Hi Robin,/); assert.match(m.text, /https:\/\/k\.test\/map\/ne/); assert.match(m.text, /45,315 ships tracked and 21 feeds live/);
  assert.match(m.text, /3 full reads a week/); assert.match(m.text, /To stop these weekly emails: https:\/\/k\.test\/u/); assert.match(m.text, /not investment advice/);
  assert.ok(!/[\u2013\u2014]/.test(m.text + m.subject), "no long dashes");
  assert.match(digestText({ entries: [], paid: true, home: "h", unsubscribe: "u", week: "2026-W51" }).text, /No new data points/);
});

test("watch alerts find rows about a watched point or a watched ticker, and ship news is a stop, a start or a new destination", () => {
  const rows = [["Nov 20th", "livestock", "a", "", "", "ne"], ["Nov 12th", "goods", "b", "", "", "la"], ["Nov 9th", "x", "c", "", "", null]];
  const points = [{ id: "ne", tied: [["/LE", "+"]] }, { id: "la", tied: [["UNP", "+"]] }];
  assert.deepEqual(watchHits(rows, points, { tickers: ["UNP"], points: [] }).map((r) => r[2]), ["b"]);
  assert.deepEqual(watchHits(rows, points, { tickers: [], points: ["ne"] }).map((r) => r[2]), ["a"]);
  assert.deepEqual(shipNews({ sog: 12, dest: "Houston" }, { sog: 0.2, dest: "HOUSTON" }), ["stopped"]);
  assert.deepEqual(shipNews({ sog: 0, dest: "" }, { sog: 9, dest: "Rotterdam" }), ["is moving again", "now gives its destination as ROTTERDAM"]);
  assert.equal(shipNews({ sog: 9, dest: "A" }, { sog: 10, dest: "a" }), null);
});

test("onboarding seeds a watchlist from the desk picked, and the founding count and daily pick are fair", () => {
  const desks = { livestock: { tied: [["Futures", ["/LE", "/GF", "/HE"]], ["Packers", ["TSN", "JBS"]]] } };
  assert.deepEqual(seedWatch("livestock", desks), ["/LE", "/GF", "TSN", "JBS"]);
  assert.deepEqual(seedWatch("macro", desks, { "/ES": {}, "/NQ": {} }), ["/ES", "/NQ"]);
  assert.deepEqual(seedWatch("nope", desks), []);
  assert.equal(foundingLeft([{ billing: { founding: true } }, { billing: {} }, {}], 100), 99);
  const pts = [{ id: "b", hot: true, what: "x" }, { id: "a", hot: true, what: "y" }, { id: "c", hot: false }];
  assert.deepEqual([0, 1, 2].map((d) => pickDaily(pts, d * 864e5).id), ["a", "b", "a"]);
  const post = dailyPost({ id: "la", name: "Port of Los Angeles", when: "Nov 12th", what: "Record October.", src: "Port of Los Angeles" }, "https://k.test");
  assert.match(post, /https:\/\/k\.test\/see\?p=la&ref=discord/); assert.ok(post.length < 2000); assert.ok(!/read:|bullish|buy|sell/i.test(post));
});

test("candidates for new entries are the readings that moved, biggest first, and never a futures tick", () => {
  assert.equal(movePct("up 4.1% on the year"), 4.1); assert.equal(movePct("fell 12% on the month"), -12); assert.equal(movePct("down 0.04 points"), null);
  const out = candidates([{ id: "nass", name: "USDA", readings: [{ label: "Placed", text: "1.89M", change: "down 7% on the year", desk: "livestock" }, { label: "Small", text: "1", change: "up 1%", desk: "livestock" }] },
    { id: "census", name: "Census", readings: [{ label: "Imports", text: "$9B", change: "up 25% on the year", desk: "goods" }] }, { id: "korvus", name: "Futures", tier: "price", readings: [{ label: "/CL", text: "70", change: "up 9%", desk: "energy" }] }]);
  assert.deepEqual(out.map((c) => c.label), ["Imports", "Placed"]); assert.match(out[0].key, /^[0-9a-f]{12}$/);
});
