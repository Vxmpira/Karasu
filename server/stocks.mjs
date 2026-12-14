// Stock prices from Financial Modeling Prep (FMP), the same paid account Korvus uses.
//
// The page asks for the tickers it is showing (a company page, the tickers tied to a map point), and the server
// answers from its own copy, asking FMP only for what it does not have or what has gone stale. A price is kept a
// minute while the US market is open and fifteen minutes while it is shut, so a busy page costs FMP a handful of
// calls, not one per visitor. Up to 50 tickers go in one call where the plan allows the batch endpoint; a plan that
// does not gets one call per ticker instead.
//
// PRICES_API_KEY is the FMP key. The owner pays for FMP through Korvus and confirmed on Dec 14th, 2026 that the
// licence covers showing these prices publicly, so both plans see the same price. Futures still come from Korvus.
//
// STATUS: written from FMP's published stable API (/stable/batch-quote and /stable/quote) and tested against
// stand-ins. Not yet run against financialmodelingprep.com from the server.

const BASE = "https://financialmodelingprep.com/stable";
const MIN = 60_000, HOUR = 60 * MIN;
/** A ticker as the page and FMP write it: AAPL, BRK.B, BF-B. Futures (with a leading slash) never reach here. */
export const SYM = /^[A-Z][A-Z0-9]{0,6}([.\-][A-Z0-9]{1,3})?$/;
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/** One FMP quote as the page needs it. FMP's stable API calls the percent changePercentage; the older one changesPercentage. */
export function readQuote(q) {
  if (!q || typeof q !== "object") return null;
  const price = num(q.price); if (price === null || !q.symbol) return null;
  const prev = num(q.previousClose), change = num(q.change) ?? (prev !== null ? price - prev : null);
  const pct = num(q.changePercentage) ?? num(q.changesPercentage) ?? (prev ? (price - prev) / prev * 100 : null);
  const t = num(q.timestamp);
  return { s: String(q.symbol).toUpperCase(), price, change, pct, prev, open: num(q.open), low: num(q.dayLow), high: num(q.dayHigh), volume: num(q.volume), at: t ? (t < 1e12 ? t * 1000 : t) : null };
}

/** Whether the US stock market is in its regular session (9:30 AM to 4 PM, New York time, Monday to Friday). Holidays count as open: the cost is only a fresher price. */
export function marketOpen(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  if (p.weekday === "Sat" || p.weekday === "Sun") return false;
  const m = Number(p.hour) * 60 + Number(p.minute);
  return m >= 9 * 60 + 30 && m < 16 * 60;
}

export function startStocks({ env = process.env, log = () => {}, fetchFn = globalThis.fetch, now = () => Date.now(), perMin = 200 } = {}) {
  const key = String(env.PRICES_API_KEY || "").trim();
  const kept = new Map(); // symbol -> { q, at } (q null: FMP has no price for it)
  const asking = new Map(); // symbol -> promise, so two pages asking at once cost one call
  let batch = true, error = "", errorAt = 0, spent = [], lastOk = 0, stopUntil = 0;

  const fresh = (k) => { if (!k) return false; const age = now() - k.at; return k.q ? age < (marketOpen(now()) ? MIN : 15 * MIN) : age < HOUR; };
  const budget = () => { const t = now(); spent = spent.filter((x) => t - x < MIN); return spent.length < perMin; };

  async function call(pathname, params) {
    spent.push(now());
    const url = `${BASE}/${pathname}?${new URLSearchParams({ ...params, apikey: key })}`;
    const r = await fetchFn(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    let j = null; try { j = await r.json(); } catch { /* an empty or broken body is handled below */ }
    const said = j && !Array.isArray(j) ? String(j["Error Message"] || j.error || j.message || "") : "";
    if (r.status === 401 || /invalid api key/i.test(said)) throw Object.assign(new Error("FMP turned down the key in PRICES_API_KEY. Check that it is the same key as FMP_KEY in Korvus's .env."), { fatal: true });
    if (r.status === 402 || r.status === 403 || /premium|subscription|plan|upgrade|exclusive/i.test(said)) throw Object.assign(new Error(said || `FMP answered ${r.status}`), { plan: true });
    if (r.status === 429) throw new Error("FMP's limit for this minute was reached. Prices catch up on their own.");
    if (!r.ok || !Array.isArray(j)) throw new Error(said || `FMP answered ${r.status}`);
    return j;
  }

  async function ask(syms) {
    const got = new Map(), asked = new Set();
    if (batch) {
      try {
        for (let i = 0; i < syms.length; i += 50) {
          if (!budget()) break;
          const part = syms.slice(i, i + 50);
          for (const q of (await call("batch-quote", { symbols: part.join(",") })).map(readQuote)) if (q) got.set(q.s, q);
          part.forEach((s) => asked.add(s));
        }
        return { got, asked };
      } catch (e) {
        if (!e.plan) throw e;
        batch = false; log(`[stocks] FMP has no batch quotes on this plan (${e.message}). Asking one ticker at a time.`);
      }
    }
    for (const s of syms.slice(0, 20)) { // one call each: at most 20 per ask, so one page cannot spend the minute
      if (!budget()) break;
      const q = (await call("quote", { symbol: s })).map(readQuote).find(Boolean);
      if (q) got.set(q.s, q);
      asked.add(s);
    }
    return { got, asked };
  }

  /** Prices for the tickers asked, from the copy where it is fresh and from FMP where it is not. */
  async function quotes(list) {
    const syms = [...new Set((list || []).map((s) => String(s || "").trim().toUpperCase()).filter((s) => SYM.test(s)))].slice(0, 50);
    if (!key) return { ok: false, off: true, quotes: {} };
    const need = now() < stopUntil ? [] : syms.filter((s) => !fresh(kept.get(s)) && !asking.has(s)); // a turned-down key is not tried again for ten minutes
    if (need.length) {
      const p = ask(need).then(({ got, asked }) => {
        const t = now(); lastOk = t; error = "";
        for (const s of asked) if (got.has(s) || !kept.get(s)?.q) kept.set(s, { q: got.get(s) || null, at: t }); // only what was asked: a miss does not wipe a price already held, and a ticker skipped for the budget is asked next time
        if (kept.size > 20_000) kept.delete(kept.keys().next().value);
      }).catch((e) => { error = e.message; errorAt = now(); if (e.fatal) stopUntil = now() + 10 * MIN; log(`[stocks] ${e.message}`); })
        .finally(() => { for (const s of need) asking.delete(s); });
      for (const s of need) asking.set(s, p);
    }
    await Promise.all(syms.map((s) => asking.get(s)).filter(Boolean));
    const out = {};
    for (const s of syms) { const k = kept.get(s); if (k && k.q) out[s] = { ...k.q, kept: k.at }; }
    return { ok: true, open: marketOpen(now()), quotes: out, ...(error && now() - errorAt < 5 * MIN ? { error } : {}) };
  }

  return {
    quotes,
    status: () => ({ key: Boolean(key), batch, held: [...kept.values()].filter((k) => k.q).length, lastOk: lastOk || null, error, errorAt: errorAt || null, callsLastMinute: spent.filter((x) => now() - x < MIN).length }),
  };
}
