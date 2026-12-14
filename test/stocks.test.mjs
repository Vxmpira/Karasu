// Stock prices from FMP: reading a quote, keeping it, the batch fallback, a bad key, and the market clock.
import test from "node:test";
import assert from "node:assert/strict";
import { startStocks, readQuote, marketOpen, SYM } from "../server/stocks.mjs";

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const AAPL = { symbol: "AAPL", name: "Apple Inc.", price: 232.8, changePercentage: 2.1008, change: 4.79, volume: 44489128, dayLow: 226.65, dayHigh: 233.13, open: 227.2, previousClose: 228.01, timestamp: 1738702801 };
const MSFT = { symbol: "MSFT", price: 410.5, changesPercentage: -0.5, change: -2.06, previousClose: 412.56, timestamp: 1738702800 };
const OPEN = Date.UTC(2026, 11, 14, 16, 0); // Monday 11 AM in New York
const SHUT = Date.UTC(2026, 11, 13, 16, 0); // Sunday

/** A stand-in for financialmodelingprep.com. `batch: false` answers the batch endpoint the way FMP answers a plan without it. */
function fmp(calls, { batch = true, badKey = false } = {}) {
  const book = { AAPL, MSFT };
  return async (url) => {
    const u = new URL(url); calls.push({ path: u.pathname, symbols: u.searchParams.get("symbols") || u.searchParams.get("symbol"), key: u.searchParams.get("apikey") });
    if (badKey) return json(401, { "Error Message": "Invalid API KEY. Please retry or visit our documentation." });
    if (u.pathname.endsWith("/batch-quote")) return batch ? json(200, u.searchParams.get("symbols").split(",").map((s) => book[s]).filter(Boolean)) : json(402, { "Error Message": "Exclusive Endpoint : This endpoint is not available under your current subscription." });
    if (u.pathname.endsWith("/quote")) return json(200, book[u.searchParams.get("symbol")] ? [book[u.searchParams.get("symbol")]] : []);
    return json(404, {});
  };
}

test("an FMP quote becomes price, move, range and the time of the last trade, under either name for the percent", () => {
  const a = readQuote(AAPL);
  assert.equal(a.s, "AAPL"); assert.equal(a.price, 232.8); assert.equal(a.pct, 2.1008); assert.equal(a.prev, 228.01); assert.equal(a.at, 1738702801000);
  assert.equal(readQuote(MSFT).pct, -0.5);
  assert.equal(readQuote({ symbol: "X", price: 10, previousClose: 8 }).pct, 25, "worked out from the previous close when FMP leaves it out");
  assert.equal(readQuote({ symbol: "X" }), null); assert.equal(readQuote(null), null);
  assert.ok(SYM.test("BRK.B") && SYM.test("BF-B") && !SYM.test("/CL") && !SYM.test("aapl;") && !SYM.test(""));
});

test("the market clock follows New York time", () => {
  assert.equal(marketOpen(OPEN), true);
  assert.equal(marketOpen(SHUT), false);
  assert.equal(marketOpen(Date.UTC(2026, 11, 14, 14, 29)), false, "9:29 AM");
  assert.equal(marketOpen(Date.UTC(2026, 11, 14, 14, 30)), true, "9:30 AM");
  assert.equal(marketOpen(Date.UTC(2026, 11, 14, 21, 0)), false, "4 PM");
});

test("with no key nothing is asked and the page is told prices are off", async () => {
  const calls = [], s = startStocks({ env: {}, fetchFn: fmp(calls) });
  assert.deepEqual(await s.quotes(["AAPL"]), { ok: false, off: true, quotes: {} });
  assert.equal(calls.length, 0); assert.equal(s.status().key, false);
});

test("one batch call for many tickers, kept a minute while the market is open, and junk symbols never sent", async () => {
  let t = OPEN; const calls = [], s = startStocks({ env: { PRICES_API_KEY: " k1 " }, fetchFn: fmp(calls), now: () => t });
  const r = await s.quotes(["aapl", "MSFT", "ZZZZ", "/CL", "a;b", "AAPL"]);
  assert.equal(calls.length, 1); assert.equal(calls[0].path, "/stable/batch-quote"); assert.equal(calls[0].symbols, "AAPL,MSFT,ZZZZ"); assert.equal(calls[0].key, "k1");
  assert.deepEqual(Object.keys(r.quotes).sort(), ["AAPL", "MSFT"]); assert.equal(r.open, true);
  t += 30_000; await s.quotes(["AAPL", "MSFT", "ZZZZ"]); assert.equal(calls.length, 1, "fresh copies and a known miss cost nothing");
  t += 31_000; await s.quotes(["AAPL", "ZZZZ"]); assert.equal(calls.length, 2, "a minute on, the price is asked again"); assert.equal(calls[1].symbols, "AAPL", "a ticker FMP has no price for is not asked again for an hour");
  assert.equal(s.status().held, 2);
});

test("prices are kept fifteen minutes while the market is shut", async () => {
  let t = SHUT; const calls = [], s = startStocks({ env: { PRICES_API_KEY: "k" }, fetchFn: fmp(calls), now: () => t });
  await s.quotes(["AAPL"]); t += 10 * 60_000; await s.quotes(["AAPL"]); assert.equal(calls.length, 1);
  t += 6 * 60_000; await s.quotes(["AAPL"]); assert.equal(calls.length, 2);
});

test("two pages asking at once cost one call", async () => {
  const calls = [], s = startStocks({ env: { PRICES_API_KEY: "k" }, fetchFn: fmp(calls), now: () => OPEN });
  const [a, b] = await Promise.all([s.quotes(["AAPL"]), s.quotes(["AAPL"])]);
  assert.equal(calls.length, 1); assert.equal(a.quotes.AAPL.price, 232.8); assert.equal(b.quotes.AAPL.price, 232.8);
});

test("a plan without batch quotes falls back to one call per ticker, and remembers", async () => {
  let t = OPEN; const calls = [], logs = [], s = startStocks({ env: { PRICES_API_KEY: "k" }, fetchFn: fmp(calls, { batch: false }), now: () => t, log: (m) => logs.push(m) });
  const r = await s.quotes(["AAPL", "MSFT"]);
  assert.deepEqual(calls.map((c) => c.path), ["/stable/batch-quote", "/stable/quote", "/stable/quote"]);
  assert.equal(r.quotes.MSFT.price, 410.5); assert.equal(s.status().batch, false); assert.ok(logs.some((m) => /batch/.test(m)));
  t += 61_000; await s.quotes(["AAPL"]); assert.equal(calls.at(-1).path, "/stable/quote"); assert.equal(calls.length, 4, "the batch endpoint is not tried again");
});

test("a turned-down key names PRICES_API_KEY, is not retried for ten minutes, and a price already held stays", async () => {
  let t = OPEN, bad = false; const calls = [];
  const good = fmp(calls), worse = fmp(calls, { badKey: true });
  const s = startStocks({ env: { PRICES_API_KEY: "k" }, fetchFn: (u) => (bad ? worse(u) : good(u)), now: () => t });
  await s.quotes(["AAPL"]); bad = true; t += 61_000;
  const r = await s.quotes(["AAPL"]);
  assert.match(r.error, /PRICES_API_KEY/); assert.equal(r.quotes.AAPL.price, 232.8, "the last good price is still shown");
  const n = calls.length; t += 5 * 60_000; await s.quotes(["AAPL"]); assert.equal(calls.length, n, "not asked again yet");
  t += 6 * 60_000; await s.quotes(["AAPL"]); assert.equal(calls.length, n + 1);
});

test("a budget per minute keeps one busy page from spending FMP's allowance, and skipped tickers are asked later", async () => {
  let t = OPEN; const calls = [], s = startStocks({ env: { PRICES_API_KEY: "k" }, fetchFn: fmp(calls, { batch: false }), now: () => t, perMin: 2 });
  const r = await s.quotes(["AAPL", "MSFT"]); // the failed batch call uses one, AAPL the other
  assert.equal(calls.length, 2); assert.ok(r.quotes.AAPL); assert.ok(!r.quotes.MSFT);
  t += 61_000; const r2 = await s.quotes(["MSFT"]); assert.ok(r2.quotes.MSFT, "MSFT was not marked as having no price");
});
