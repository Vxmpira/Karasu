// The reader: Crown writes a desk's read from the feeds' figures and approves it. Code only decides whether it may be shown.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startReader, parse, shape, check } from "../server/reader.mjs";
import { fake } from "./fake-sources.mjs";
import { boot, account } from "./helpers.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "karasu-reader-"));
const crown = (kind) => ({ CROWN_URL: kind === "desk-reader" ? "https://crown.test/" : `https://${kind.replace("-reader", "")}.crown.test`, CROWN_KEY: "karasu-reader-shared-key-0000" });
// What the feeds would hand the reader: two weekly figures and a price board, which has a tier.
const board = (oil = "421.3M barrels") => ({ public: () => [
  { id: "eia", name: "EIA", readings: [{ label: "US crude stocks", text: oil, change: "down 1.9M on the week", period: "Week to Nov 20th", desk: "energy" }, { label: "Refinery use", text: "92.3%", change: "", period: "Week to Nov 20th", desk: "energy" }, { label: "Cattle on feed", text: "11.59M head", period: "Nov 1st", desk: "livestock" }] },
  { id: "korvus", name: "Korvus futures feed", tier: "live", readings: [{ label: "WTI crude", text: "61.20", change: "+0.50%", period: "Live, 9:00:05 AM ET", desk: "energy" }] }] });
const good = { label: "Stocks falling, runs high", tone: "bull", weight: "Medium", horizon: "Weeks", text: "US crude stocks stand at 421.3M barrels, down 1.9M on the week, while refinery use is 92.3%. Refiners are pulling hard on a shrinking pile.", checks: ["Watch whether stocks fall again in the next weekly report."] };

test("a model's reply is read for its one JSON object, and a draft is held to its shape", () => {
  assert.deepEqual(parse('<think>maybe {"a":1}</think>\n```json\n{"approve": true, "reason": "fine"}\n```'), { approve: true, reason: "fine" });
  assert.equal(parse("I cannot do that."), null); assert.equal(parse("[1,2]"), null);
  assert.equal(shape(good), null);
  assert.match(shape({ ...good, tone: "moon" }), /tone/); assert.match(shape({ ...good, text: "Too short." }), /two to four sentences/); assert.match(shape({ ...good, checks: [] }), /things to watch/); assert.match(shape(null), /JSON/);
});

test("a draft may only use numbers that are in its figures, and may not give advice", () => {
  const figs = board().public().flatMap((s) => s.readings.filter((r) => r.desk === "energy").map((r) => ({ ...r, source: s.name })));
  assert.equal(check(good, figs), null);
  assert.match(check({ ...good, text: good.text + " That is 3% under the five year norm of 434.2M." }, figs), /not in the figures: 3, 434\.2/);
  assert.match(check({ ...good, text: good.text + " You should buy the dip." }, figs), /advice/);
  assert.match(check({ ...good, checks: ["Our price target for crude would move on that report."] }, figs), /advice/);
  assert.match(check({ ...good, label: "Stocks falling \u2014 runs high" }, figs), /long dash/);
  assert.match(check({ ...good, text: good.text + " A Bloomberg screen would show the same." }, figs), /another firm/);
  assert.equal(check({ ...good, text: good.text + " Funds that are short would feel that, and refiners buy more crude when runs rise." }, figs), null, "describing what traders do is not advice");
  assert.match(check({ ...good, text: good.text + " That leaves a record short in the market." }, figs), /calls something "record", and the figures do not say that/);
  assert.match(check({ ...good, checks: ["This is the lowest level of stocks since the spring."] }, figs), /claim about history \("lowest level of stocks since"\)/);
  assert.equal(check({ ...good, text: good.text + " That is a record draw." }, [...figs, { label: "Weekly draw", text: "a record for November", period: "Week to Nov 20th", source: "EIA" }]), null, "a record is fine when a figure says so");
  assert.equal(check({ ...good, text: good.text + " Refinery use is the larger of the two moves." }, figs), null, "comparing the figures with each other is fine");
});

test("Crown writes a read, Crown approves it, and it is published with the figures it came from", async () => {
  const calls = [], dir = tmp(), t = Date.parse("2026-11-30T19:10:00Z"), r = startReader({ env: crown("desk-reader"), dataDir: dir, fetchFn: fake(calls), feeds: board(), now: () => t, auto: false, log() {} });
  assert.deepEqual([r.status().on, r.status().room, r.status().desks.length], [true, "", 7]);
  assert.deepEqual(r.public({ paid: true }), { have: [], desks: {} });
  const row = await r.run("energy");
  assert.deepEqual([row.last.ok, row.figures, row.read.when], [true, 3, "Nov 30th, 2:10 PM ET"]);
  assert.equal(calls.length, 2, "one call to write, one to approve");
  assert.ok(calls.every((u) => u === "https://crown.test/api/feed/read")); assert.equal(r.status().room, "deep-logic", "Crown says which room wrote");
  const pub = r.public({ paid: true });
  assert.deepEqual(pub.have, ["energy"]);
  assert.match(pub.desks.energy.text, /US crude stocks stands at 421\.3M barrels/);
  assert.deepEqual(pub.desks.energy.figures.map((f) => f.source), ["EIA", "EIA", "Korvus futures feed"]);
  assert.deepEqual(r.public({ paid: false }), { desks: {}, have: ["energy"] }, "a free account learns a read exists, not what it says");
  // it survives a restart, and a desk with one figure is not written
  const again = startReader({ env: crown("desk-reader"), dataDir: dir, fetchFn: fake(calls), feeds: board(), now: () => t + 1000, auto: false, log() {} });
  assert.equal(again.public({ paid: true }).desks.energy.label, "Figures agree for now");
  assert.match((await again.run("livestock")).last.reason, /fewer than two live figures/);
  assert.equal(await again.run("nonsense"), null);
  assert.ok(!fs.readFileSync(path.join(dir, "reader.json"), "utf8").includes("shared-key"), "the key is never written down");
});

test("a draft with a made-up number is sent back once with the reason, and thinking around the answer is ignored", async () => {
  const calls = [], r = startReader({ env: crown("loose-reader"), dataDir: tmp(), fetchFn: fake(calls), feeds: board(), auto: false, log() {} });
  const row = await r.run("energy");
  assert.deepEqual([row.last.ok, calls.length], [true, 3], "first draft refused by the number rule, second written and approved");
  assert.ok(!r.public({ paid: true }).desks.energy.text.includes("77.7"));
  const think = startReader({ env: crown("think-reader"), dataDir: tmp(), fetchFn: fake([]), feeds: board(), auto: false, log() {} });
  assert.equal((await think.run("energy")).last.ok, true);
});

test("advice is never published, and neither is a read Crown does not approve", async () => {
  const pushy = startReader({ env: crown("pushy-reader"), dataDir: tmp(), fetchFn: fake([]), feeds: board(), auto: false, log() {} });
  const a = await pushy.run("energy");
  assert.deepEqual([a.last.ok, a.read], [false, null]); assert.match(a.last.reason, /reads as advice \("You should"\)/);
  const strict = startReader({ env: crown("strict-reader"), dataDir: tmp(), fetchFn: fake([]), feeds: board(), auto: false, log() {} });
  const b = await strict.run("energy");
  assert.equal(b.last.ok, false); assert.match(b.last.reason, /Crown did not approve it: The second sentence claims more/);
  assert.deepEqual(strict.public({ paid: true }).have, []);
});

test("problems reaching Crown are named plainly and the last approved read stays", async () => {
  let t = Date.parse("2026-11-30T12:00:00Z"); const dir = tmp(), ok = startReader({ env: crown("desk-reader"), dataDir: dir, fetchFn: fake([]), feeds: board(), now: () => t, auto: false, log() {} });
  await ok.run("energy");
  const badKey = startReader({ env: { ...crown("desk-reader"), CROWN_KEY: "some-other-shared-key-000000" }, dataDir: dir, fetchFn: fake([]), feeds: board(), now: () => t, auto: false, log() {} });
  const row = await badKey.run("energy");
  assert.match(row.last.reason, /must equal KARASU_READER_KEY/); assert.equal(row.read.label, "Figures agree for now", "the earlier read is still shown");
  assert.match((await startReader({ env: crown("old"), dataDir: tmp(), fetchFn: fake([]), feeds: board(), auto: false, log() {} }).run("energy")).last.reason, /needs the update that adds \/api\/feed\/read/);
  assert.match((await startReader({ env: crown("asleep"), dataDir: tmp(), fetchFn: fake([]), feeds: board(), auto: false, log() {} }).run("energy")).last.reason, /room engine is not set up/);
  assert.match((await startReader({ env: crown("desk-reader"), dataDir: tmp(), fetchFn: async () => { throw new Error("ECONNREFUSED"); }, feeds: board(), auto: false, log() {} }).run("energy")).last.reason, /could not be reached/);
  const off = startReader({ env: { CROWN_URL: "https://crown.test", CROWN_KEY: "too-short" }, dataDir: tmp(), feeds: board(), auto: false, log() {} });
  assert.deepEqual([off.status().on, off.status().missing], [false, ["CROWN_KEY"]], "a key shorter than Crown accepts counts as missing");
  // a read older than a week is no longer shown
  t += 8 * 24 * 3_600_000; assert.deepEqual(ok.public({ paid: true }).have, []);
});

test("the timer writes a desk when its figures change, not when a price ticks, and a pulled read stays down", async () => {
  let t = Date.parse("2026-11-30T12:00:00Z"), oil = "421.3M barrels"; const calls = [];
  const feeds = { public: () => board(oil).public() }, r = startReader({ env: crown("desk-reader"), dataDir: tmp(), fetchFn: fake(calls), feeds, now: () => t, auto: false, log() {} });
  await r.tick(); assert.equal(calls.length, 2, "energy is written; livestock has one figure and the rest have none");
  t += 7 * 3_600_000; await r.tick(); assert.equal(calls.length, 2, "nothing changed but the price, so nothing is written");
  oil = "419.0M barrels"; await r.tick(); assert.equal(calls.length, 4, "a new weekly figure is a reason to write again");
  oil = "418.2M barrels"; t += 3_600_000; await r.tick(); assert.equal(calls.length, 4, "but not more often than the gap allows");
  const pulled = r.pull("energy"); assert.deepEqual([pulled.read, pulled.paused], [null, true]);
  t += 30 * 3_600_000; await r.tick(); assert.equal(calls.length, 4, "a pulled desk is left alone");
  await r.run("energy"); assert.equal(r.status().desks[0].paused, false); assert.equal(calls.length, 6);
  t += 25 * 3_600_000; await r.tick(); assert.equal(calls.length, 8, "and a read is refreshed after a day");
});

test("reads reach paid accounts only, and the owner runs and pulls them from the admin page", async () => {
  const env = { ...crown("desk-reader"), ADMIN_TOKEN: "owner-token-for-tests-0001", OWNER_EMAILS: "trader1@example.com", EIA_API_KEY: "eia-secret-key" };
  const s = await boot(env, { feedOptions: { auto: false, fetchFn: fake([]) } });
  try {
    await s.feeds.run("eia"); await s.feeds.run("cftc");
    const owner = s.client(), free = s.client(), admin = s.client(), tok = { "X-Admin-Token": env.ADMIN_TOKEN };
    await owner.post("/api/auth/signup", account(1)); await free.post("/api/auth/signup", account(2));
    assert.equal((await s.client().get("/api/reads")).status, 401);
    assert.deepEqual((await owner.get("/api/reads")).json, { have: [], desks: {} });
    const keys = (await admin.get("/api/admin/keys", tok)).json;
    assert.deepEqual([keys.reader.on, keys.reader.desks.find((d) => d.id === "energy").figures > 2], [true, true]);
    assert.ok(!JSON.stringify(keys.reader).includes("shared-key") && !JSON.stringify(keys.reader).includes("crown.test"), "the admin page is never sent the key or the address");
    assert.equal((await admin.post("/api/admin/reader/energy/run", {})).status, 401);
    assert.equal((await admin.post("/api/admin/reader/nonsense/run", {}, tok)).status, 404);
    assert.equal((await admin.post("/api/admin/reader/energy/run", {}, tok)).json.started, true);
    await s.reader.run("livestock"); // runs queue behind each other, so this one finishing means energy has finished
    const mine = (await owner.get("/api/reads")).json;
    assert.ok(mine.have.includes("energy")); assert.equal(mine.desks.energy.label, "Figures agree for now"); assert.ok(mine.desks.energy.figures.length > 2 && mine.desks.energy.when.endsWith("ET"));
    const theirs = (await free.get("/api/reads")).json;
    assert.deepEqual([theirs.desks, theirs.have.includes("energy")], [{}, true]);
    const pulled = (await admin.post("/api/admin/reader/energy/pull", {}, tok)).json;
    assert.equal(pulled.desk.paused, true); assert.ok(!(await owner.get("/api/reads")).json.have.includes("energy"));
  } finally { s.close(); }
  const off = await boot({ ADMIN_TOKEN: "owner-token-for-tests-0001" });
  try { const r = await off.client().post("/api/admin/reader/energy/run", {}, { "X-Admin-Token": "owner-token-for-tests-0001" }); assert.equal(r.status, 400); assert.match(r.json.error, /CROWN_URL, CROWN_KEY\./); } finally { off.close(); }
});
