// Companies listed outside the US, from OpenFIGI: paging, the weekly list, and what the country panel gets.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startListings, readPage, tidy, publicView, MARKETS } from "../server/listings.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "karasu-listings-"));
const json = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, json: async () => body });

/** A stand-in for api.openfigi.com: London has two pages, Japan one, and every other market none. */
function figi(calls, { codes = MARKETS.map((m) => m[0]), busyOnce = false, badKey = false } = {}) {
  let busy = busyOnce;
  return async (url, opts) => {
    const body = opts.body ? JSON.parse(opts.body) : null; calls.push({ url, body, key: opts.headers["X-OPENFIGI-APIKEY"] || "" });
    if (badKey) return json(401, { error: "Invalid API key." });
    if (url.endsWith("/v3/mapping/values/exchCode")) return json(200, { values: codes });
    if (busy) { busy = false; return json(429, { error: "Too many requests." }, { "retry-after": "1" }); }
    if (body.exchCode === "LN" && !body.start) return json(200, { data: [{ figi: "BBG000BDTBL9", compositeFIGI: "BBG000BDTBL9", ticker: "AZN", name: "ASTRAZENECA PLC", exchCode: "LN" }, { figi: "BBG000C2PW58", ticker: "BP/", name: "BP PLC", exchCode: "LN" }], next: "page2", total: 3 });
    if (body.exchCode === "LN" && body.start === "page2") return json(200, { data: [{ figi: "BBG000BPH459", ticker: "VOD", name: "VODAFONE GROUP PLC" }, { figi: "BBG000BDTBL9", ticker: "AZN", name: "ASTRAZENECA PLC" }, { ticker: "", name: "NO TICKER" }], total: 3 });
    if (body.exchCode === "JP") return json(200, { data: [{ figi: "BBG000BLNXT1", ticker: "7203", name: "TOYOTA MOTOR CORP" }], total: 1 });
    return json(200, { data: [], total: 0 });
  };
}

test("an OpenFIGI page becomes rows of ticker, name and identifier, and a wrong answer says so", () => {
  const p = readPage({ data: [{ ticker: "AZN", name: "ASTRAZENECA PLC", figi: "F1", compositeFIGI: "C1" }, { ticker: "X" }], next: "n", total: 9 });
  assert.deepEqual(p, { rows: [["AZN", "ASTRAZENECA PLC", "C1"]], next: "n", total: 9 });
  assert.equal(readPage({ data: [] }).next, null);
  assert.throws(() => readPage({ error: "Invalid filter." }), /OpenFIGI answered: Invalid filter/);
  assert.throws(() => readPage({ values: [] }), /no list of securities/);
  assert.deepEqual(tidy([["b", "Beta", ""], ["A", "alpha", ""], ["B", "Beta again", ""]]), [["A", "alpha", ""], ["b", "Beta", ""]], "one line per ticker, in name order");
});

test("a run pages through each market, keeps the list on disk and hands the panel countries", async () => {
  const calls = [], dir = tmp(), logs = [];
  const l = startListings({ env: { LISTINGS_API_KEY: "k1" }, dataDir: dir, fetchFn: figi(calls), auto: false, gapMs: 0, log: (m) => logs.push(m) });
  assert.deepEqual(l.view().countries, {}, "nothing before the first run");
  await l.run();
  assert.ok(calls.every((c) => c.key === "k1"), "the key goes in OpenFIGI's header");
  const ln = calls.filter((c) => c.body && c.body.exchCode === "LN");
  assert.deepEqual(ln.map((c) => c.body), [{ exchCode: "LN", marketSecDes: "Equity", securityType2: "Common Stock" }, { exchCode: "LN", marketSecDes: "Equity", securityType2: "Common Stock", start: "page2" }]);
  const v = l.view();
  assert.deepEqual(Object.keys(v.countries).sort(), ["Japan", "United Kingdom"], "markets with no companies are left out");
  assert.deepEqual(v.countries["United Kingdom"][0].rows, [["AZN", "ASTRAZENECA PLC"], ["BP/", "BP PLC"], ["VOD", "VODAFONE GROUP PLC"]]);
  assert.equal(v.countries["United Kingdom"][0].market, "London Stock Exchange");
  assert.equal(v.countries["United Kingdom"][0].count, 3);
  const st = l.status();
  assert.equal(st.key, true); assert.equal(st.error, "");
  assert.equal(st.markets.find((m) => m.code === "JP").companies, 1);
  assert.equal(st.skipped.length, MARKETS.length - 2, "every empty market is named");
  // A restart reads the saved list without asking OpenFIGI again.
  const again = startListings({ env: {}, dataDir: dir, fetchFn: () => { throw new Error("should not be called"); }, auto: false });
  assert.equal(again.view().countries.Japan[0].rows[0][1], "TOYOTA MOTOR CORP");
  assert.equal(again.status().key, false);
});

test("a market OpenFIGI does not know is skipped by name, a busy answer is waited out, and a bad key stops the run", async () => {
  const calls = [], waits = [];
  const l = startListings({ env: {}, dataDir: tmp(), fetchFn: figi(calls, { codes: ["LN"], busyOnce: true }), auto: false, gapMs: 0, sleep: async (ms) => { waits.push(ms); } });
  await l.run();
  assert.ok(waits.includes(1500), "retry-after is honoured");
  assert.equal(l.view().countries["United Kingdom"][0].count, 3);
  assert.ok(l.status().skipped.some((s) => /Japanese exchanges \(OpenFIGI has no code JP\)/.test(s)));
  assert.ok(!calls.some((c) => c.body && c.body.exchCode === "JP"), "an unknown code is never asked for");

  const bad = [], b = startListings({ env: { LISTINGS_API_KEY: "wrong" }, dataDir: tmp(), fetchFn: figi(bad, { badKey: true }), auto: false, gapMs: 0, log: () => {} });
  await b.run();
  assert.match(b.status().error, /turned down the key in LISTINGS_API_KEY/);
  assert.equal(bad.filter((c) => c.body).length, 1, "one refusal is enough to stop, so the other markets are not tried");
});

test("a market that fails keeps its last good list", async () => {
  const dir = tmp(), calls = [];
  const one = startListings({ env: {}, dataDir: dir, fetchFn: figi(calls), auto: false, gapMs: 0 });
  await one.run();
  const two = startListings({ env: {}, dataDir: dir, auto: false, gapMs: 0, log: () => {}, fetchFn: async (url, opts) => (url.endsWith("exchCode") ? json(200, { values: ["LN"] }) : json(500, {})) });
  await two.run();
  assert.equal(two.view().countries["United Kingdom"][0].count, 3);
  assert.match(two.status().error, /1 market failed\. Last: London Stock Exchange: OpenFIGI answered 500/);
});

test("every market names a country the map uses, once per code", () => {
  const world = JSON.parse(fs.readFileSync(new URL("../web/app/world110.json", import.meta.url), "utf8"));
  const names = new Set((world.objects ? Object.values(world.objects)[0].geometries : world.features).map((g) => g.properties.name));
  for (const [code, , country] of MARKETS) assert.ok(names.has(country), `${code}: ${country} is not a country on the map`);
  assert.equal(new Set(MARKETS.map((m) => m[0])).size, MARKETS.length);
  assert.deepEqual(publicView({ markets: { HK: { rows: [["700", "TENCENT", "f"]], at: 1 }, CH: { rows: [["600519", "KWEICHOW MOUTAI", "f"]], at: 1, partial: true } } }).countries.China.map((m) => [m.code, m.partial]), [["HK", false], ["CH", true]], "one country can have two markets");
});
