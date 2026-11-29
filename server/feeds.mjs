// Live feeds. Each source is a small collector that reads one public service on a timer and keeps its latest
// readings. Readings are facts with a date and a source: no reads, no advice. They are saved to data/feeds.json
// so a restart starts from the last good values. A source that needs a key stays off until the key is in .env.
import fs from "node:fs";
import path from "node:path";

const HOUR = 3_600_000;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-21" or a Date becomes "Nov 21st, 2026". Read as a calendar date, never shifted by a time zone. */
export function day(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof v === "string" ? v : new Date(v).toISOString());
  if (!m) return String(v);
  const n = Number(m[3]), s = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `${MON[Number(m[2]) - 1]} ${n}${s}, ${m[1]}`;
}
const monthOf = (v) => { const m = /^(\d{4})-(\d{2})/.exec(v); return m ? `${MON[Number(m[2]) - 1]} ${m[1]}` : String(v); };
const num = (v) => { if (v === null || v === undefined || v === "" || v === ".") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const fmt = (n, dp = 0) => n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
/** "up 1.2", "down 0.4" or "unchanged", with a unit and a span such as "on the week". */
function moved(d, dp, unit, span) {
  if (d === null || !Number.isFinite(d)) return "";
  const a = Math.abs(d); if (Number(a.toFixed(dp)) === 0) return `unchanged ${span}`;
  return `${d > 0 ? "up" : "down"} ${fmt(a, dp)}${unit} ${span}`;
}
/** How a net position changed in a week, worded so a smaller short is never read as "up". */
function netMoved(now, was) {
  const d = now - was, a = fmt(Math.abs(d)); if (d === 0) return "unchanged on the week";
  if (now >= 0 && was < 0) return "flipped from net short on the week"; if (now < 0 && was >= 0) return "flipped from net long on the week";
  return now >= 0 ? `${d > 0 ? "up" : "down"} ${a} on the week` : `${a} ${d > 0 ? "less" : "more"} short on the week`;
}
const money = (n) => { const a = Math.abs(n); return (n < 0 ? "-" : "") + "$" + (a >= 1e9 ? fmt(a / 1e9, a >= 1e10 ? 1 : 2) + "B" : a >= 1e6 ? fmt(a / 1e6, a >= 1e8 ? 0 : 1) + "M" : fmt(a)); };
const need = (cond, msg) => { if (!cond) throw new Error(msg); };

/* ---------- CFTC Commitments of Traders: who is long and short each futures contract. No key. */
const COT = [["067651", "/CL", "WTI crude", "energy", /CRUDE|WTI/i], ["023651", "/NG", "Natural gas", "energy", /NAT(URAL)?\.? GAS|HENRY HUB/i], ["057642", "/LE", "Live cattle", "livestock", /LIVE CATTLE/i], ["061641", "/GF", "Feeder cattle", "livestock", /FEEDER CATTLE/i], ["054642", "/HE", "Lean hogs", "livestock", /LEAN HOGS/i]];
const cftc = {
  id: "cftc", name: "CFTC Commitments of Traders", env: null, every: 6 * HOUR,
  what: "Funds' long and short positions in each futures contract, weekly",
  async run({ get }) {
    const where = `cftc_contract_market_code in(${COT.map((c) => `'${c[0]}'`).join(",")})`;
    const rows = await get("https://publicreporting.cftc.gov/resource/72hh-3qpy.json?$where=" + encodeURIComponent(where) + "&$order=" + encodeURIComponent("report_date_as_yyyy_mm_dd DESC") + "&$limit=40");
    need(Array.isArray(rows) && rows.length, "CFTC returned no rows for the contract codes asked for.");
    need("m_money_positions_long_all" in rows[0], "CFTC rows have no managed money columns. Columns seen: " + Object.keys(rows[0]).slice(0, 14).join(", "));
    const out = [], missing = [];
    for (const [code, sym, name, desk, expect] of COT) {
      const r = rows.filter((x) => x.cftc_contract_market_code === code).sort((a, b) => String(b.report_date_as_yyyy_mm_dd).localeCompare(String(a.report_date_as_yyyy_mm_dd)));
      if (!r.length) { missing.push(name); continue; }
      // A code that points at some other market would give a confident wrong number, so the market's own name is checked first.
      const market = String(r[0].market_and_exchange_names || r[0].contract_market_name || "").trim();
      if (market && !expect.test(market)) { missing.push(`${name} (code ${code} is "${market}")`); continue; }
      const net = (x) => num(x.m_money_positions_long_all) - num(x.m_money_positions_short_all), now = net(r[0]), was = r[1] ? net(r[1]) : null;
      out.push({ key: "cot" + sym, label: `Funds in ${name === "WTI crude" ? name : name.toLowerCase()} futures`, value: now, text: `${fmt(Math.abs(now))} contracts net ${now >= 0 ? "long" : "short"}`,
        change: was === null ? "" : netMoved(now, was), period: "Week to " + day(r[0].report_date_as_yyyy_mm_dd), desk, sym,
        note: `${market ? market + ". " : ""}Managed money: ${fmt(num(r[0].m_money_positions_long_all))} long, ${fmt(num(r[0].m_money_positions_short_all))} short. Open interest ${fmt(num(r[0].open_interest_all) || 0)}.` });
    }
    need(out.length, "None of the contract codes matched a row.");
    return { readings: out, note: missing.length ? "Left out: " + missing.join(", ") : "" };
  },
};

/* ---------- USAspending.gov: federal contract dollars by company, parent level, trailing twelve months. No key. */
const CONTRACTORS = [["LMT", "Lockheed Martin", ["LOCKHEED MARTIN"]], ["RTX", "RTX", ["RTX CORPORATION", "RAYTHEON"]], ["GD", "General Dynamics", ["GENERAL DYNAMICS"]], ["BA", "Boeing", ["BOEING"]], ["NOC", "Northrop Grumman", ["NORTHROP GRUMMAN"]],
  ["HII", "Huntington Ingalls", ["HUNTINGTON INGALLS"]], ["LHX", "L3Harris", ["L3HARRIS"]], ["PLTR", "Palantir", ["PALANTIR"]], ["BWXT", "BWX Technologies", ["BWX TECHNOLOGIES", "BWXT"]], ["KBR", "KBR", ["KBR"]], ["VVX", "V2X", ["V2X"]], ["LEU", "Centrus Energy", ["CENTRUS", "AMERICAN CENTRIFUGE"]]];
const usaspending = {
  id: "usaspending", name: "USAspending.gov", env: null, every: 24 * HOUR,
  caveat: "Defense awards reach this source about 90 days late, so the last three months run light for defense contractors.",
  what: "Federal contract dollars by company over the last twelve months",
  async run({ get, sleep }) {
    const out = [], missing = [];
    for (const [sym, name, words] of CONTRACTORS) {
      let best = null;
      for (const keyword of words) {
        const j = await get("https://api.usaspending.gov/api/v2/recipient/", { method: "POST", body: JSON.stringify({ keyword, award_type: "contracts", sort: "amount", order: "desc", limit: 10, page: 1 }) });
        // A parent record already includes its subsidiaries, so the largest matching record is the fullest count without adding anything twice.
        for (const r of (j && j.results) || []) { const a = num(r.amount); if (a === null || a <= 0) continue; if (!best || a > best.amount) best = { amount: a, parent: r.recipient_level === "P", as: r.name }; }
        await sleep(350);
      }
      if (!best) { missing.push(name); continue; }
      out.push({ key: "fed" + sym, label: `Federal contracts to ${name}`, value: best.amount, text: money(best.amount), change: "", period: "Last 12 months", desk: "contracts", sym,
        note: `Recorded as ${best.as}${best.parent ? ", with its subsidiaries" : ", one company record"}.` });
    }
    need(out.length, "No recipient matched any of the company names searched.");
    out.sort((a, b) => b.value - a.value);
    return { readings: out, note: missing.length ? "No match for: " + missing.join(", ") : "" };
  },
};

/* ---------- US Energy Information Administration: the weekly petroleum and gas numbers. Free key. */
const EIA = [["PET.WCESTUS1.W", "US crude oil in storage", 1e-3, 1, "M barrels", "energy", "/CL"], ["PET.W_EPC0_SAX_YCUOK_MBBL.W", "Crude at Cushing, Oklahoma", 1e-3, 1, "M barrels", "energy", "/CL"], ["PET.WGTSTUS1.W", "US gasoline in storage", 1e-3, 1, "M barrels", "energy", null],
  ["PET.WPULEUS3.W", "US refineries running at", 1, 1, "%", "energy", null], ["PET.WCRFPUS2.W", "US crude production", 1e-3, 2, "M barrels a day", "energy", "/CL"], ["NG.NW2_EPG0_SWO_R48_BCF.W", "Natural gas in storage, lower 48", 1, 0, " Bcf", "energy", "/NG"]];
const eia = {
  id: "eia", name: "US Energy Information Administration", env: "EIA_API_KEY", every: 3 * HOUR,
  what: "Oil and gas inventories, refinery runs and output, weekly",
  async run({ get, key, sleep }) {
    const out = [], missing = [];
    for (const [series, label, scale, dp, unit, desk, sym] of EIA) {
      const j = await get(`https://api.eia.gov/v2/seriesid/${series}?api_key=${encodeURIComponent(key)}`);
      const rows = ((j && j.response && j.response.data) || []).filter((r) => num(r.value) !== null).sort((a, b) => String(b.period).localeCompare(String(a.period)));
      if (!rows.length) { missing.push(label); continue; }
      const now = num(rows[0].value) * scale, was = rows[1] ? num(rows[1].value) * scale : null, pct = unit === "%";
      out.push({ key: series, label, value: now, text: fmt(now, dp) + unit, change: was === null ? "" : moved(now - was, dp, pct ? " points" : unit.startsWith("M") ? "M" : unit, "on the week"), period: "Week to " + day(rows[0].period), desk, sym: sym || undefined, note: "" });
      await sleep(250);
    }
    need(out.length, "EIA returned no data for any series.");
    return { readings: out, note: missing.length ? "No data for: " + missing.join(", ") : "" };
  },
};

/* ---------- FRED, St. Louis Fed: rates, the dollar, jobs and prices. Free key. */
const FRED = [["DFF", "Fed funds rate", 2, "%", "day"], ["DGS2", "2-year Treasury yield", 2, "%", "day"], ["DGS10", "10-year Treasury yield", 2, "%", "day"], ["DTWEXBGS", "US dollar, broad index", 2, "", "day"], ["UNRATE", "US unemployment rate", 1, "%", "month"], ["CPIAUCSL", "US inflation, year on year", 1, "%", "yoy"]];
const fred = {
  id: "fred", name: "FRED (St. Louis Fed)", env: "FRED_API_KEY", every: 6 * HOUR,
  // The FRED API terms of use ask for this notice, a link to the terms, and a line saying use means agreeing to them.
  notice: "This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis. By using these figures you agree to the FRED® API terms of use.", terms: "https://fred.stlouisfed.org/docs/api/terms_of_use.html",
  what: "Rates, the dollar, jobs and inflation",
  async run({ get, key, sleep }) {
    const out = [], missing = [];
    for (const [id, label, dp, unit, kind] of FRED) {
      const j = await get(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${encodeURIComponent(key)}&file_type=json&sort_order=desc&limit=${kind === "yoy" ? 14 : 6}`);
      const obs = ((j && j.observations) || []).map((o) => ({ date: o.date, v: num(o.value) })).filter((o) => o.v !== null);
      if (!obs.length || (kind === "yoy" && obs.length < 14)) { missing.push(label); continue; }
      let now, was, period, span;
      if (kind === "yoy") { const yoy = (i) => (obs[i].v / obs[i + 12].v - 1) * 100; now = yoy(0); was = yoy(1); period = monthOf(obs[0].date); span = "on the month"; }
      else { now = obs[0].v; was = obs[1] ? obs[1].v : null; period = kind === "month" ? monthOf(obs[0].date) : day(obs[0].date); span = kind === "month" ? "on the month" : "on the day"; }
      out.push({ key: id, label, value: now, text: fmt(now, dp) + unit, change: was === null ? "" : moved(now - was, dp, unit === "%" ? " points" : "", span), period, desk: "macro", note: "" });
      await sleep(250);
    }
    need(out.length, "FRED returned no observations for any series.");
    return { readings: out, note: missing.length ? "No data for: " + missing.join(", ") : "" };
  },
};

export const SOURCES = [cftc, usaspending, eia, fred];

/**
 * Starts the feeds. Returns:
 *   public()  what the terminal shows: sources that have readings
 *   status()  what the owner sees: every source, its key, last run and any error
 *   run(id)   runs one source now
 */
export function startFeeds({ env = process.env, dataDir, log = () => {}, fetchFn = globalThis.fetch, sources = SOURCES, auto = true, pause = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const file = path.join(dataDir, "feeds.json");
  let state = {}; try { state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* first run */ }
  const save = () => { try { fs.mkdirSync(dataDir, { recursive: true }); const tmp = file + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(state)); fs.renameSync(tmp, file); } catch (e) { log(`[feeds] could not save: ${e.message}`); } };
  const keyOf = (s) => (s.env ? String(env[s.env] || "").trim() : "");
  const on = (s) => !s.env || Boolean(keyOf(s));
  const running = new Set(), timers = new Map();
  /** A key must never reach a log, the admin page or the saved file, so it is cut out of every error message. */
  const scrub = (s, text) => { const k = keyOf(s); return String(text || "").split(k && k.length > 5 ? k : "\u0000").join("[key]").slice(0, 300); };

  function getter(s) {
    return async (url, opts = {}) => {
      const r = await fetchFn(url, { ...opts, signal: AbortSignal.timeout(25_000), headers: { "User-Agent": env.SEC_USER_AGENT || "Karasu BlackCrownVxJ.LLC@outlook.com", Accept: "application/json", ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(opts.headers || {}) } });
      if (!r.ok) { const t = await r.text().catch(() => ""); throw new Error(`${new URL(url).host} answered ${r.status}. ${t.replace(/\s+/g, " ").slice(0, 160)}`); }
      return r.json();
    };
  }
  async function run(id) {
    const s = sources.find((x) => x.id === id); if (!s) return null;
    if (!on(s)) return row(s);
    if (running.has(id)) return row(s);
    running.add(id); const prev = state[id] || {};
    try {
      const out = await s.run({ get: getter(s), key: keyOf(s), sleep: pause });
      state[id] = { at: Date.now(), tried: Date.now(), ok: true, error: "", note: out.note || "", readings: out.readings };
      log(`[feeds] ${id}: ${out.readings.length} readings`);
    } catch (e) {
      state[id] = { ...prev, tried: Date.now(), ok: false, error: scrub(s, e && e.name === "TimeoutError" ? "The source did not answer in 25 seconds." : (e && e.message) || "Unknown error") };
      log(`[feeds] ${id} failed: ${state[id].error}`);
    } finally { running.delete(id); save(); }
    return row(s);
  }
  function row(s) {
    const st = state[s.id] || {};
    return { id: s.id, name: s.name, what: s.what, env: s.env || "", on: on(s), running: running.has(s.id), everyHours: s.every / HOUR, at: st.at || null, tried: st.tried || null, ok: st.ok ?? null, error: st.error || "", note: st.note || "", readings: (st.readings || []).length };
  }
  function schedule(s, i) {
    if (!auto || !on(s)) return;
    const loop = async () => { await run(s.id); const st = state[s.id] || {}; const t = setTimeout(loop, st.ok ? s.every : Math.min(s.every, HOUR / 2)); t.unref(); timers.set(s.id, t); };
    const due = ((state[s.id] && state[s.id].ok && state[s.id].at) || 0) + s.every - Date.now();
    const t = setTimeout(loop, Math.max(4000 + i * 5000, due)); t.unref(); timers.set(s.id, t);
  }
  sources.forEach(schedule);
  return {
    run,
    status: () => sources.map(row),
    public: () => sources.filter((s) => on(s) && state[s.id] && (state[s.id].readings || []).length).map((s) => ({ id: s.id, name: s.name, at: state[s.id].at, readings: state[s.id].readings, ...(s.notice ? { notice: s.notice, terms: s.terms } : {}), ...(s.caveat ? { caveat: s.caveat } : {}) })),
    stop: () => { for (const t of timers.values()) clearTimeout(t); timers.clear(); },
  };
}
