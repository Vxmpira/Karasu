// Companies listed on exchanges outside the US, from OpenFIGI, Bloomberg's free and open register of security identifiers.
//
// Once a week the server asks OpenFIGI for every listed common stock in each country below and keeps the list in
// data/listings.json, so a restart starts from the last good copy. The country panel on the map shows it.
//
// The service is free. LISTINGS_API_KEY is optional: with no key OpenFIGI allows 5 filter requests a minute, with
// a free key 20. Each request returns up to 100 companies, so a full run takes about half an hour with a key and
// a couple of hours without one. It runs in the background and saves after each country.
//
// What OpenFIGI gives is a ticker, a name and an identifier (FIGI). No market value, sector or price.
// Its terms let FIGI identifiers be used and passed on freely, in business too. Names come "as is", with no promise
// of accuracy, so the panel says where they come from.
//
// STATUS: written from OpenFIGI's published API documentation and tested against stand-ins. Not yet run against
// api.openfigi.com from the server: the first run is the test, and the owner page shows what it found.
import fs from "node:fs";
import path from "node:path";

const BASE = "https://api.openfigi.com";
const WEEK = 7 * 864e5, PAGE_CAP = 150; // OpenFIGI stops a filter at 150 pages of 100 (15,000 results)

/**
 * The countries asked for: [Bloomberg composite exchange code, what the panel calls the market, country as the map names it].
 * A composite code covers every exchange in the country and gives one line per company, not one per trading venue.
 * Codes are checked against OpenFIGI's own list before each run, so a wrong one is skipped and named, never guessed at.
 */
export const MARKETS = [
  ["LN", "London Stock Exchange", "United Kingdom"],
  ["JP", "Japanese exchanges", "Japan"],
  ["HK", "Hong Kong Stock Exchange", "China"],
  ["CH", "Shanghai and Shenzhen exchanges", "China"],
  ["CN", "Canadian exchanges", "Canada"],
  ["GR", "German exchanges", "Germany"],
  ["FP", "Euronext Paris", "France"],
  ["NA", "Euronext Amsterdam", "Netherlands"],
  ["SW", "SIX Swiss Exchange", "Switzerland"],
  ["IM", "Borsa Italiana", "Italy"],
  ["SM", "Spanish exchanges", "Spain"],
  ["SS", "Nasdaq Stockholm", "Sweden"],
  ["AU", "Australian Securities Exchange", "Australia"],
  ["KS", "Korea Exchange", "South Korea"],
  ["TT", "Taiwan exchanges", "Taiwan"],
  ["IN", "Indian exchanges", "India"],
  ["BZ", "B3 (Brazil)", "Brazil"],
  ["MM", "Mexican Stock Exchange", "Mexico"],
  ["SJ", "Johannesburg Stock Exchange", "South Africa"],
];

/** One page of an OpenFIGI filter answer, turned into rows of [ticker, name, figi]. Throws when the answer is not a filter answer. */
export function readPage(j) {
  if (!j || typeof j !== "object") throw new Error("OpenFIGI sent something that is not JSON.");
  if (j.error) throw new Error("OpenFIGI answered: " + String(j.error).slice(0, 160));
  if (!Array.isArray(j.data)) throw new Error("OpenFIGI's answer has no list of securities.");
  const rows = [];
  for (const d of j.data) {
    const ticker = String((d && d.ticker) || "").trim(), name = String((d && d.name) || "").trim(), figi = String((d && (d.compositeFIGI || d.figi)) || "").trim();
    if (ticker && name) rows.push([ticker, name, figi]);
  }
  return { rows, next: typeof j.next === "string" && j.next ? j.next : null, total: Number.isFinite(Number(j.total)) ? Number(j.total) : null };
}

/** Drops repeats (the same company under one ticker twice) and sorts by name, the way the panel lists them. */
export function tidy(rows) {
  const seen = new Map();
  for (const r of rows) { const k = r[0].toUpperCase(); if (!seen.has(k)) seen.set(k, r); }
  return [...seen.values()].sort((a, b) => a[1].localeCompare(b[1], "en", { sensitivity: "base" }) || a[0].localeCompare(b[0]));
}

/** What the browser gets: countries, each with its markets and their companies. Only markets that came back with companies. */
export function publicView(saved) {
  const countries = {};
  for (const [code, market, country] of MARKETS) {
    const m = saved.markets && saved.markets[code];
    if (!m || !Array.isArray(m.rows) || !m.rows.length) continue;
    (countries[country] ||= []).push({ code, market, at: m.at, count: m.rows.length, partial: Boolean(m.partial), rows: m.rows.map((r) => [r[0], r[1]]) });
  }
  return { source: "OpenFIGI", countries };
}

export function startListings({ env = process.env, dataDir, log = () => {}, fetchFn = globalThis.fetch, now = () => Date.now(), auto = true, gapMs = null, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), first = 2 * 60_000 } = {}) {
  const key = String(env.LISTINGS_API_KEY || "").trim(), file = path.join(dataDir, "listings.json");
  const gap = gapMs ?? (key ? 3_100 : 12_100); // 20 or 5 requests a minute, with a little room
  let saved = { markets: {}, runAt: 0, ranFor: 0, error: "", skipped: [] }, running = null, timer = null, view = null, last = 0;
  try { const j = JSON.parse(fs.readFileSync(file, "utf8")); if (j && j.markets) saved = { ...saved, ...j }; } catch { /* first run */ }

  async function figi(pathname, body) {
    const wait = last + gap - now(); if (wait > 0) await sleep(wait);
    for (let tries = 0; ; tries++) {
      last = now();
      const r = await fetchFn(BASE + pathname, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", Accept: "application/json", ...(key ? { "X-OPENFIGI-APIKEY": key } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30_000) });
      if (r.status === 429 && tries < 3) { const s = Number(r.headers && r.headers.get && r.headers.get("retry-after")); await sleep((Number.isFinite(s) && s > 0 ? s : 60) * 1000 + 500); continue; }
      if (r.status === 401) throw new Error("OpenFIGI turned down the key in LISTINGS_API_KEY. Check it, or leave it empty to run without one.");
      if (!r.ok) throw Object.assign(new Error(`OpenFIGI answered ${r.status}.`), { status: r.status });
      return r.json();
    }
  }

  function save() {
    try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify(saved)); fs.renameSync(file + ".tmp", file); }
    catch (e) { log(`[listings] could not save the list: ${e.message}`); }
    view = null;
  }

  async function runOnce() {
    const started = now(), skipped = [];
    // The codes OpenFIGI knows today. A code it does not know is skipped and named on the owner page.
    let known = null;
    try { const v = await figi("/v3/mapping/values/exchCode"); if (v && Array.isArray(v.values)) known = new Set(v.values.map(String)); } catch (e) { log(`[listings] could not read OpenFIGI's exchange codes: ${e.message}`); }
    let got = 0, failed = 0, lastError = "";
    for (const [code, market, country] of MARKETS) {
      if (known && !known.has(code)) { skipped.push(`${market} (OpenFIGI has no code ${code})`); continue; }
      try {
        const rows = []; let start = null, pages = 0, total = null;
        do {
          const page = readPage(await figi("/v3/filter", { exchCode: code, marketSecDes: "Equity", securityType2: "Common Stock", ...(start ? { start } : {}) }));
          rows.push(...page.rows); start = page.next; pages++; if (total === null) total = page.total;
        } while (start && pages < PAGE_CAP);
        const list = tidy(rows);
        if (!list.length) { skipped.push(`${market} (no companies came back)`); continue; }
        saved.markets[code] = { country, market, at: now(), rows: list, total, partial: Boolean(start) };
        got++; save();
        log(`[listings] ${market}: ${list.length} companies${start ? " (OpenFIGI's 15,000 limit was reached, so the list is not complete)" : ""}`);
      } catch (e) {
        failed++; lastError = `${market}: ${String((e && e.message) || e).slice(0, 160)}`;
        log(`[listings] ${lastError}. The last good list for it is kept.`);
        if (/LISTINGS_API_KEY/.test(lastError)) break; // a bad key fails every market the same way
      }
    }
    saved.runAt = started; saved.ranFor = now() - started; saved.skipped = skipped;
    saved.error = failed ? `${failed} market${failed > 1 ? "s" : ""} failed. Last: ${lastError}` : got ? "" : "No market came back with companies.";
    save();
  }

  function run() { return (running ||= runOnce().catch((e) => { saved.error = String((e && e.message) || e).slice(0, 200); log(`[listings] ${saved.error}`); }).finally(() => { running = null; })); }

  if (auto) {
    // A week after the last run, or soon after start when there is no list yet. The timer is checked every hour.
    const due = () => !running && now() - (saved.runAt || 0) >= WEEK;
    const kick = setTimeout(() => { if (due()) run(); }, first); kick.unref && kick.unref();
    timer = setInterval(() => { if (due()) run(); }, 60 * 60_000); timer.unref && timer.unref();
  }

  return {
    run,
    /** The list for the browser, built once per change. */
    view: () => (view ||= publicView(saved)),
    status: () => ({ key: Boolean(key), running: Boolean(running), runAt: saved.runAt || null, ranFor: saved.ranFor || 0, error: saved.error || "", skipped: saved.skipped || [],
      markets: MARKETS.map(([code, market, country]) => { const m = saved.markets[code]; return { code, market, country, companies: m ? m.rows.length : 0, at: m ? m.at : null, partial: Boolean(m && m.partial) }; }) }),
    stop: () => { if (timer) clearInterval(timer); },
  };
}
