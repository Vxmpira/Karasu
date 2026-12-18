import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { goodImo, readRecord, readAnswer, loadOf, startVessels } from "../server/vessels.mjs";

const SAMPLE = { MASTERDATA: { IMO: 9755725, NAME: "THE JUDGE", FLAG: "MH", TYPE: "Bitumen Tanker", BUILT: 2016, BUILDER: "HYUNDAI MIPO DOCKYARD CO., LTD.", OWNER: "MINSHENG YANGYUE TIANJIN SHPG", MANAGER: "TRAFIGURA MARITIME LOGISTICS", CLASS: "BUREAU VERITAS", LENGTH: 183.059, BEAM: 32.2, MAXDRAUGHT: 10.5, GT: 28013, NT: 8403, DWT: 36681, TEU: 0, CRUDE: 0, GAS: 0 } };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "vessels-"));
const answer = (status, body) => async () => ({ ok: status < 400, status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });

test("IMO check digit and reading VesselFinder's record", () => {
  assert.equal(goodImo("9755725"), true);
  assert.equal(goodImo("9755726"), false);
  assert.equal(goodImo("123"), false);
  const r = readRecord(SAMPLE.MASTERDATA);
  assert.equal(r.imo, "9755725"); assert.equal(r.owner, "MINSHENG YANGYUE TIANJIN SHPG"); assert.equal(r.maxDraught, 10.5); assert.equal(r.dwt, 36681);
  assert.equal(r.teu, null, "zero capacity reads as none");
  assert.equal(readAnswer([SAMPLE]).length, 1); assert.equal(readAnswer(SAMPLE).length, 1); assert.equal(readAnswer([]).length, 0);
  assert.equal(loadOf(9.8, 10.5).label, "Loaded"); assert.equal(loadOf(7, 10.5).label, "Partly loaded"); assert.match(loadOf(5, 10.5).label, /^Light/); assert.equal(loadOf(null, 10.5), null);
});

test("looks a ship up once, keeps it on disk, and sends the key and IMO", async () => {
  const dir = tmp(); const urls = [];
  const v = startVessels({ env: { VESSEL_API_KEY: "k1" }, dataDir: dir, fetchFn: async (u) => { urls.push(u); return answer(200, [SAMPLE])(); } });
  assert.equal(v.cached("9755725"), null);
  const a = await v.lookup("9755725"); assert.equal(a.ok, true); assert.equal(a.rec.name, "THE JUDGE");
  const b = await v.lookup("9755725"); assert.equal(b.rec.name, "THE JUDGE");
  assert.equal(urls.length, 1, "the second lookup comes from what is kept");
  assert.match(urls[0], /^https:\/\/api\.vesselfinder\.com\/masterdata\?userkey=k1&imo=9755725$/);
  assert.equal(v.status().usedToday, 1); assert.equal(v.status().creditsToday, 3); assert.equal(v.status().kept, 1);
  v.flush();
  const again = startVessels({ env: { VESSEL_API_KEY: "k1" }, dataDir: dir, fetchFn: async () => { throw new Error("should not ask"); } });
  assert.equal(again.cached("9755725").rec.owner, "MINSHENG YANGYUE TIANJIN SHPG");
  assert.equal((await again.lookup("9755725")).rec.dwt, 36681);
});

test("spends nothing on a bad IMO, without a key, or past the daily limit", async () => {
  let calls = 0; const fetchFn = async () => { calls++; return answer(200, [SAMPLE])(); };
  const none = startVessels({ env: {}, fetchFn });
  assert.equal((await none.lookup("9755725")).off, true);
  const v = startVessels({ env: { VESSEL_API_KEY: "k", VESSEL_PER_DAY: "1" }, fetchFn });
  assert.equal((await v.lookup("9755726")).ok, false);
  assert.equal((await v.lookup("9755725")).ok, true);
  const capped = await v.lookup("9074729"); assert.equal(capped.limit, true);
  assert.equal(calls, 1);
});

test("a ship with no record costs nothing and is remembered", async () => {
  let calls = 0; const v = startVessels({ env: { VESSEL_API_KEY: "k", VESSEL_PER_DAY: "1" }, fetchFn: async () => { calls++; return answer(200, [])(); } });
  const a = await v.lookup("9074729"); assert.equal(a.ok, true); assert.equal(a.rec, null);
  assert.equal(v.status().usedToday, 0, "a miss is not charged, so it does not count against the day");
  await v.lookup("9074729"); assert.equal(calls, 1);
});

test("a refused key or an error answer is reported and not kept", async () => {
  const v = startVessels({ env: { VESSEL_API_KEY: "bad" }, fetchFn: answer(403, "Forbidden") });
  const a = await v.lookup("9755725"); assert.equal(a.ok, false);
  assert.match(v.status().error, /VESSEL_API_KEY/); assert.equal(v.cached("9755725"), null); assert.equal(v.status().usedToday, 0);
  const w = startVessels({ env: { VESSEL_API_KEY: "k" }, fetchFn: answer(200, { error: "Not enough credits" }) });
  assert.equal((await w.lookup("9755725")).ok, false); assert.match(w.status().error, /Not enough credits/);
});
