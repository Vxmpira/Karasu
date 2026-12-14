// Drafted map entries with a stand-in feed. No server and no library.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startDrafts, draftText } from "../server/drafts.mjs";

test("big moves become drafts, only approved ones reach the feed, and a restart keeps them", () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "karasu-drafts-"));
  const sources = [{ id: "eia", name: "EIA", readings: [{ label: "US crude oil in storage", text: "401.2M barrels", change: "down 5.4% on the week", period: "Week to Dec 11th", desk: "energy" }, { label: "Gasoline", text: "220M barrels", change: "up 0.4% on the week", desk: "energy" }] }, { id: "korvus", name: "Futures", tier: "live", readings: [{ label: "WTI", text: "55", change: "down 9% on the day", desk: "energy" }] }];
  const feeds = { public: () => sources }, now = () => Date.UTC(2026, 11, 14, 15);
  const d = startDrafts({ dataDir, feeds, env: {}, log() {}, auto: false, now });
  assert.equal(d.scan(), 1, "only the 5% move from a dated source"); assert.equal(d.scan(), 0, "not twice");
  const [p] = d.list().pending; assert.equal(p.draft, "US crude oil in storage at 401.2M barrels, down 5.4% on the week");
  assert.deepEqual(d.rows(), [], "nothing on the map before approval");
  const e = d.approve(p.key, "US crude stocks fall 5.4% in a week to 401.2M barrels"); assert.equal(e.when, "Dec 14th");
  assert.deepEqual(d.rows(), [["Dec 14th", "energy", "US crude stocks fall 5.4% in a week to 401.2M barrels", "flat", "", null]]);
  const again = startDrafts({ dataDir, feeds, env: {}, log() {}, auto: false, now }); assert.equal(again.rows().length, 1); assert.equal(again.scan(), 0, "an approved move is not drafted again");
  assert.ok(again.remove(p.key)); assert.deepEqual(again.rows(), []);
  assert.equal(draftText({ label: "A", text: "1", change: "up 6% \u2014 on the day" }), "A at 1, up 6%, on the day");
});
