// Company filings from SEC EDGAR, fetched when a ticker page asks for them and kept for half an hour.
//
// What it returns for a ticker: the material events a company has reported (8-K, with each item in plain words),
// its latest annual and quarterly reports, and what insiders have bought and sold (Form 4, read from the filing itself).
// These are public record, so both plans get them. Each row links to the filing on sec.gov.
//
// No API key. SEC asks for a contact in the User-Agent header (SEC_USER_AGENT) and no more than 10 requests a second,
// so every request here waits its turn, 150 ms apart.
//
// STATUS: written from EDGAR's published formats and tested against stand-ins. Not yet run against sec.gov from the server.
import fs from "node:fs";
import path from "node:path";
import { day } from "./feeds.mjs";

const DAY = 864e5, KEEP = 30 * 60_000;
/** 8-K item numbers in plain words. An item not listed here is shown by its number. */
const ITEMS = { "1.01": "Entered a material agreement", "1.02": "Ended a material agreement", "1.03": "Bankruptcy or receivership", "1.05": "Material cybersecurity incident", "2.01": "Completed an acquisition or a sale of assets", "2.02": "Results of operations", "2.03": "Took on a material financial obligation", "2.04": "An obligation came due early", "2.05": "Restructuring or exit costs", "2.06": "Material impairment",
  "3.01": "Listing rule notice or delisting", "3.02": "Sold unregistered shares", "3.03": "Changed shareholders' rights", "4.01": "Changed auditor", "4.02": "Earlier financial statements withdrawn", "5.01": "Change in control", "5.02": "Director or officer change", "5.03": "Bylaw or fiscal year change", "5.07": "Shareholder vote results", "7.01": "Disclosure to all investors at once", "8.01": "Other event" };
/** Form 4 transaction codes. Buys and sells on the open market are the ones a trader reads; the rest are pay and paperwork. */
const DEALS = { P: ["bought", true], S: ["sold", true], A: ["was awarded", false], M: ["exercised options for", false], X: ["exercised options for", false], F: ["had withheld for tax", false], G: ["gave away", false], C: ["converted into", false], D: ["returned to the company", false] };
const num = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return v === "" || v == null || !Number.isFinite(n) ? null : n; };
const fmt = (n, dp = 0) => Number(n).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
const money = (n) => (n >= 1e9 ? "$" + fmt(n / 1e9, 2) + "B" : n >= 1e6 ? "$" + fmt(n / 1e6, 2) + "M" : n >= 1e3 ? "$" + fmt(n / 1e3, 0) + "K" : "$" + fmt(n, 0));

/** Reads one Form 4 (the XML the insider filed): who, their role, and each kind of transaction added up. */
export function readForm4(xml) {
  const s = String(xml || ""), one = (src, tag) => { const m = new RegExp("<" + tag + ">\\s*(?:<value>)?\\s*([^<]*?)\\s*(?:</value>)?\\s*</" + tag + ">", "i").exec(src); return m ? m[1].trim() : ""; }, yes = (v) => /^(1|true)$/i.test(v);
  const owner = one(s, "rptOwnerName"); if (!owner) return null;
  const role = one(s, "officerTitle") || (yes(one(s, "isDirector")) ? "Director" : yes(one(s, "isTenPercentOwner")) ? "10% owner" : yes(one(s, "isOfficer")) ? "Officer" : "Insider");
  const sums = {};
  for (const part of s.split(/<nonDerivativeTransaction>/i).slice(1)) {
    const t = part.split(/<\/nonDerivativeTransaction>/i)[0], code = (/<transactionCode>\s*([A-Z])\s*</i.exec(t) || [])[1], shares = num(one((/<transactionShares>([\s\S]*?)<\/transactionShares>/i.exec(t) || [])[1] || "", "value")), price = num(one((/<transactionPricePerShare>([\s\S]*?)<\/transactionPricePerShare>/i.exec(t) || [])[1] || "", "value"));
    if (!code || shares === null) continue;
    const a = (sums[code] ||= { code, shares: 0, value: 0, priced: 0 }); a.shares += shares; if (price) { a.value += shares * price; a.priced += shares; }
  }
  const trades = Object.values(sums).map((a) => ({ code: a.code, shares: a.shares, price: a.priced ? a.value / a.priced : null, value: a.priced ? a.value : null, market: Boolean((DEALS[a.code] || [])[1]) })).sort((a, b) => Number(b.market) - Number(a.market) || b.shares - a.shares);
  const text = trades.map((t) => `${(DEALS[t.code] || ["reported a transaction in"])[0]} ${fmt(t.shares)} shares` + (t.price ? ` at $${fmt(t.price, 2)}, about ${money(t.value)}` : "")).join("; ");
  return { owner, role, trades, text: text || "reported holdings, no share transaction", market: trades.some((t) => t.market) };
}

export function startFilings({ env = process.env, dataDir, log = () => {}, fetchFn = globalThis.fetch, now = () => Date.now(), gap = 150 } = {}) {
  const UA = env.SEC_USER_AGENT || "Karasu BlackCrownVxJ.LLC@outlook.com", mapFile = path.join(dataDir, "sec-tickers.json");
  let map = { at: 0, by: {} }, mapError = "", loading = null, last = 0, chain = Promise.resolve();
  try { const j = JSON.parse(fs.readFileSync(mapFile, "utf8")); if (j && j.by) map = j; } catch { /* first run */ }
  const sec = (url, text) => {
    const run = async () => {
      const wait = last + gap - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait)); last = Date.now();
      const r = await fetchFn(url, { headers: { "User-Agent": UA, Accept: text ? "application/xml, text/xml, */*" : "application/json", "Accept-Encoding": "gzip, deflate" }, signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw Object.assign(new Error(`The SEC answered ${r.status}.`), { status: r.status });
      return text ? r.text() : r.json();
    };
    const p = chain.then(run, run); chain = p.catch(() => {}); return p;
  };
  /** Ticker to SEC filer number, from the list SEC publishes. Refreshed once a day; the last good copy is kept on disk. */
  async function loadMap() {
    const j = await sec("https://www.sec.gov/files/company_tickers_exchange.json"), f = (j && j.fields) || [], iC = f.indexOf("cik"), iN = f.indexOf("name"), iT = f.indexOf("ticker");
    if (iC < 0 || iT < 0 || !Array.isArray(j.data)) throw new Error("The SEC ticker list has changed its format.");
    const by = {}; for (const row of j.data) { const t = String(row[iT] || "").toUpperCase(); if (t && !by[t]) by[t] = [Number(row[iC]), String(row[iN] || "")]; }
    if (!Object.keys(by).length) throw new Error("The SEC ticker list came back empty.");
    map = { at: now(), by }; mapError = "";
    try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(mapFile + ".tmp", JSON.stringify(map)); fs.renameSync(mapFile + ".tmp", mapFile); } catch (e) { log(`[filings] could not save the ticker list: ${e.message}`); }
    log(`[filings] ${Object.keys(by).length} tickers matched to SEC filers`);
  }
  async function ready() {
    if (Object.keys(map.by).length && now() - map.at < DAY) return;
    try { await (loading ||= loadMap().finally(() => { loading = null; })); }
    catch (e) { mapError = String((e && e.message) || e).slice(0, 200); if (!Object.keys(map.by).length) throw e; /* an old list still answers */ }
  }

  async function build(symbol, cik, listed) {
    const sub = await sec(`https://data.sec.gov/submissions/CIK${String(cik).padStart(10, "0")}.json`), r = (sub && sub.filings && sub.filings.recent) || {}, rows = [];
    for (let i = 0; i < (r.form || []).length; i++) rows.push({ form: String(r.form[i] || ""), date: String((r.filingDate || [])[i] || ""), period: String((r.reportDate || [])[i] || ""), acc: String((r.accessionNumber || [])[i] || ""), doc: String((r.primaryDocument || [])[i] || ""), items: String((r.items || [])[i] || "") });
    const folder = (x) => `https://www.sec.gov/Archives/edgar/data/${cik}/${x.acc.replace(/-/g, "")}/`, link = (x) => (x.acc ? folder(x) + x.doc : ""), since = (days) => new Date(now() - days * DAY).toISOString().slice(0, 10);
    const events = rows.filter((x) => (x.form === "8-K" || x.form === "6-K") && x.date >= since(370)).slice(0, 12).map((x) => {
      const codes = x.items.split(",").map((s) => s.trim()).filter(Boolean), told = codes.filter((c) => c !== "9.01"); // 9.01 only says exhibits are attached
      return { date: x.date, when: day(x.date), form: x.form, items: codes, what: x.form === "6-K" ? ["Report from a company listed abroad"] : (told.length ? told : codes).map((c) => ITEMS[c] || "Item " + c), results: codes.includes("2.02"), url: link(x) };
    });
    const reports = rows.filter((x) => /^(10-K|10-Q|20-F|40-F)$/.test(x.form)).slice(0, 4).map((x) => ({ date: x.date, when: day(x.date), form: x.form, kind: x.form === "10-Q" ? "Quarterly report" : "Annual report", period: x.period ? day(x.period) : "", url: link(x) }));
    const recent = rows.filter((x) => x.form === "4" && x.date >= since(120)), insiders = [];
    for (const x of recent.slice(0, 8)) {
      // The list points at a styled page (xslF345X05/name.xml). The filing itself is the same name without that folder.
      const raw = x.doc.replace(/^xsl[^/]*\//, ""); let read = null;
      if (/\.xml$/i.test(raw)) { try { read = readForm4(await sec(folder(x) + raw, true)); } catch { /* the row is still listed, without its detail */ } }
      insiders.push({ date: x.date, when: day(x.date), owner: read ? read.owner : "", role: read ? read.role : "", text: read ? read.text : "", market: Boolean(read && read.market), url: link(x) });
    }
    return { ok: true, symbol, cik, name: String((sub && sub.name) || listed || symbol), asOf: now(), events, reports, insiders, insidersIn120Days: recent.length, page: `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${String(cik).padStart(10, "0")}&type=&dateb=&owner=include&count=40` };
  }

  const cache = new Map();
  return {
    /** Filings for one ticker. Resolves to { ok: true, ... } or { ok: false, status, error }. */
    async company(symbol) {
      const sym = String(symbol || "").trim().toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9.\-]{0,9}$/.test(sym)) return { ok: false, status: 400, error: "That is not a company ticker." };
      try { await ready(); } catch { return { ok: false, status: 502, error: "The SEC ticker list did not load. Try again in a minute." }; }
      const hit = map.by[sym.replace(/\./g, "-")] || map.by[sym.replace(/[.\-]/g, "")];
      if (!hit) return { ok: false, status: 404, error: "The SEC has no filer under this ticker." };
      const c = cache.get(hit[0]); if (c && now() - c.at < KEEP) return c.p;
      const p = build(sym, hit[0], hit[1]).catch((e) => { cache.delete(hit[0]); return { ok: false, status: 502, error: e && e.status === 404 ? "The SEC has no filings page for this company." : "The SEC did not answer just now. Try again in a minute." }; });
      cache.set(hit[0], { at: now(), p }); if (cache.size > 400) cache.delete(cache.keys().next().value);
      return p;
    },
    warm: () => ready().catch((e) => log(`[filings] the ticker list did not load: ${String((e && e.message) || e).slice(0, 160)}`)),
    status: () => ({ tickers: Object.keys(map.by).length, at: map.at || null, error: mapError, kept: cache.size }),
  };
}
