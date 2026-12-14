// Live feeds. Each source is a small collector that reads one public service on a timer and keeps its latest
// readings. Readings are facts with a date and a source: no reads, no advice. They are saved to data/feeds.json
// so a restart starts from the last good values. A source that needs a key stays off until the key is in .env.
import fs from "node:fs";
import path from "node:path";
import { HOUR, MON, day, monthOf, num, fmt, moved, money, need, FIPS } from "./feedkit.mjs";
import { MORE } from "./world.mjs";
import { KEYED } from "./keyed.mjs";
export { day };

/** How a net position changed in a week, worded so a smaller short is never read as "up". */
function netMoved(now, was) {
  const d = now - was, a = fmt(Math.abs(d)); if (d === 0) return "unchanged on the week";
  if (now >= 0 && was < 0) return "flipped from net short on the week"; if (now < 0 && was >= 0) return "flipped from net long on the week";
  return now >= 0 ? `${d > 0 ? "up" : "down"} ${a} on the week` : `${a} ${d > 0 ? "less" : "more"} short on the week`;
}

/* ---------- CFTC Commitments of Traders: who is long and short each futures contract. No key. */
const COT = [["067651", "/CL", "WTI crude", "energy", /CRUDE|WTI/i], ["023651", "/NG", "Natural gas", "energy", /NAT(URAL)?\.? GAS|HENRY HUB/i], ["057642", "/LE", "Live cattle", "livestock", /LIVE CATTLE/i], ["061641", "/GF", "Feeder cattle", "livestock", /FEEDER CATTLE/i], ["054642", "/HE", "Lean hogs", "livestock", /LEAN HOGS/i],
  // Metals and crops have no futures page of their own yet, so these carry a desk and no ticker.
  ["088691", "/GC", "Gold", "metals", /GOLD/i, true], ["084691", "/SI", "Silver", "metals", /SILVER/i, true], ["085692", "/HG", "Copper", "metals", /COPPER/i, true], ["002602", "/ZC", "Corn", "crops", /CORN/i, true], ["005602", "/ZS", "Soybeans", "crops", /SOYBEANS/i, true], ["001602", "/ZW", "Wheat", "crops", /WHEAT/i, true]];
// The report names its columns unevenly (one has a doubled underscore), so each side lists the spellings it may come under.
const COT_GROUPS = [["Producers", ["prod_merc_positions_long", "prod_merc_positions_long_all"], ["prod_merc_positions_short", "prod_merc_positions_short_all"]], ["Swap dealers", ["swap_positions_long_all", "swap_positions_long"], ["swap__positions_short_all", "swap_positions_short_all", "swap__positions_short", "swap_positions_short"]],
  ["Managed money", ["m_money_positions_long_all"], ["m_money_positions_short_all"]], ["Other reportables", ["other_rept_positions_long", "other_rept_positions_long_all"], ["other_rept_positions_short", "other_rept_positions_short_all"]]];
const cftc = {
  id: "cftc", name: "CFTC Commitments of Traders", env: null, every: 6 * HOUR,
  what: "Funds' long and short positions in each futures contract, weekly",
  async run({ get }) {
    const where = `cftc_contract_market_code in(${COT.map((c) => `'${c[0]}'`).join(",")})`;
    const rows = await get("https://publicreporting.cftc.gov/resource/72hh-3qpy.json?$where=" + encodeURIComponent(where) + "&$order=" + encodeURIComponent("report_date_as_yyyy_mm_dd DESC") + "&$limit=" + COT.length * 60);
    need(Array.isArray(rows) && rows.length, "CFTC returned no rows for the contract codes asked for.");
    need("m_money_positions_long_all" in rows[0], "CFTC rows have no managed money columns. Columns seen: " + Object.keys(rows[0]).slice(0, 14).join(", "));
    const out = [], missing = [], series = {}, detail = {};
    for (const [code, sym, name, desk, expect, noPage] of COT) {
      const r = rows.filter((x) => x.cftc_contract_market_code === code).sort((a, b) => String(b.report_date_as_yyyy_mm_dd).localeCompare(String(a.report_date_as_yyyy_mm_dd)));
      if (!r.length) { missing.push(name); continue; }
      // A code that points at some other market would give a confident wrong number, so the market's own name is checked first.
      const market = String(r[0].market_and_exchange_names || r[0].contract_market_name || "").trim();
      if (market && !expect.test(market)) { missing.push(`${name} (code ${code} is "${market}")`); continue; }
      const net = (x) => num(x.m_money_positions_long_all) - num(x.m_money_positions_short_all), now = net(r[0]), was = r[1] ? net(r[1]) : null;
      out.push({ key: "cot" + sym, label: `Funds in ${name === "WTI crude" ? name : name.toLowerCase()} futures`, value: now, text: `${fmt(Math.abs(now))} contracts net ${now >= 0 ? "long" : "short"}`,
        change: was === null ? "" : netMoved(now, was), period: "Week to " + day(r[0].report_date_as_yyyy_mm_dd), desk, sym: noPage ? undefined : sym,
        note: `${market ? market.replace(/\.+$/, "") + ". " : ""}Managed money: ${fmt(num(r[0].m_money_positions_long_all))} long, ${fmt(num(r[0].m_money_positions_short_all))} short. Open interest ${fmt(num(r[0].open_interest_all) || 0)}.` });
      // A year of weeks behind the figure, and the week's positions by trader group, for the desks.
      const yr = r.slice(0, 52), iso = (x) => String(x.report_date_as_yyyy_mm_dd).slice(0, 10);
      series["cot" + sym] = yr.map((x) => [iso(x), net(x)]).reverse();
      const L = (x) => num(x.m_money_positions_long_all), S = (x) => num(x.m_money_positions_short_all), span = (fn) => { const v = yr.map(fn).filter((n) => n !== null); return { lo: Math.min(...v), hi: Math.max(...v), avg: v.reduce((a, b) => a + b, 0) / v.length }; };
      const groups = [];
      for (const [who, longs, shorts] of COT_GROUPS) {
        const side = (x, names) => { for (const n of names) if (num(x[n]) !== null) return num(x[n]); return null; }, g = (x) => { const a = side(x, longs), b = side(x, shorts); return a === null || b === null ? null : a - b; };
        const nowG = g(r[0]), wasG = r[1] ? g(r[1]) : null; if (nowG !== null) groups.push([who, nowG, wasG === null ? null : nowG - wasG]);
      }
      detail["pos" + sym] = { name, market, date: iso(r[0]), week: "Week to " + day(r[0].report_date_as_yyyy_mm_dd), weeks: yr.length, longs: L(r[0]), longsChg: r[1] ? L(r[0]) - L(r[1]) : null, shorts: S(r[0]), shortsChg: r[1] ? S(r[0]) - S(r[1]) : null, longsYear: span(L), shortsYear: span(S), groups };
    }
    need(out.length, "None of the contract codes matched a row.");
    return { readings: out, series, detail, note: missing.length ? "Left out: " + missing.join(", ") : "" };
  },
};

/* ---------- USAspending.gov: federal contract dollars by company, parent level, trailing twelve months. No key. */
const CONTRACTORS = [["LMT", "Lockheed Martin", ["LOCKHEED MARTIN"]], ["RTX", "RTX", ["RTX CORPORATION", "RAYTHEON"]], ["GD", "General Dynamics", ["GENERAL DYNAMICS"]], ["BA", "Boeing", ["BOEING"]], ["NOC", "Northrop Grumman", ["NORTHROP GRUMMAN"]],
  ["HII", "Huntington Ingalls", ["HUNTINGTON INGALLS"]], ["LHX", "L3Harris", ["L3HARRIS"]], ["PLTR", "Palantir", ["PALANTIR"]], ["BWXT", "BWX Technologies", ["BWX TECHNOLOGIES", "BWXT"]], ["KBR", "KBR", ["KBR"]], ["VVX", "V2X", ["V2X"]], ["LEU", "Centrus Energy", ["CENTRUS", "AMERICAN CENTRIFUGE"]]];
const usaspending = {
  id: "usaspending", name: "USAspending.gov", env: null, every: 24 * HOUR,
  caveat: "Defense awards reach this source about 90 days late, so the last three months run light for defense contractors.",
  what: "Federal contract dollars by company over the last twelve months",
  async run({ get, sleep, today }) {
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
    // Contract dollars by the state the work is done in, last 12 months, for the state panels. Kept apart so a problem here costs only the panels.
    const detail = {}; let stateNote = "";
    try {
      const end = today(), start = new Date(end.getTime() - 365 * 24 * HOUR), iso = (d) => d.toISOString().slice(0, 10);
      const j = await get("https://api.usaspending.gov/api/v2/search/spending_by_geography/", { method: "POST", body: JSON.stringify({ scope: "place_of_performance", geo_layer: "state", filters: { time_period: [{ start_date: iso(start), end_date: iso(end) }], award_type_codes: ["A", "B", "C", "D"] } }) });
      const by = {}; for (const r of (j && j.results) || []) { const amt = num(r.aggregated_amount); if (/^[A-Z]{2}$/.test(String(r.shape_code)) && amt !== null) by[r.shape_code] = { text: money(amt), perPerson: num(r.per_capita) }; }
      if (Object.keys(by).length >= 40) detail.stateAwards = { asOf: "12 months to " + day(iso(end)), by }; else stateNote = "Contract dollars by state did not come back complete.";
    } catch (e) { stateNote = "Contract dollars by state did not load."; }
    return { readings: out, detail, note: [missing.length ? "No match for: " + missing.join(", ") + "." : "", stateNote].filter(Boolean).join(" ") };
  },
};

/* ---------- US Energy Information Administration: the weekly petroleum and gas numbers. Free key. */
const EIA = [["PET.WCESTUS1.W", "US crude oil in storage", 1e-3, 1, "M barrels", "energy", "/CL"], ["PET.W_EPC0_SAX_YCUOK_MBBL.W", "Crude at Cushing, Oklahoma", 1e-3, 1, "M barrels", "energy", "/CL"], ["PET.WGTSTUS1.W", "US gasoline in storage", 1e-3, 1, "M barrels", "energy", null],
  ["PET.WPULEUS3.W", "US refineries running at", 1, 1, "%", "energy", null], ["PET.WCRFPUS2.W", "US crude production", 1e-3, 2, "M barrels a day", "energy", "/CL"], ["NG.NW2_EPG0_SWO_R48_BCF.W", "Natural gas in storage, lower 48", 1, 0, " Bcf", "energy", "/NG"]];
const EIA_SPOT = [["PET.RBRTE.D", "Brent spot", "spot/BZ", 2], ["PET.RWTC.D", "WTI spot", "spot/CL", 2], ["NG.RNGWHHD.D", "Henry Hub spot gas", "spot/NG", 2]];
const eia = {
  id: "eia", name: "US Energy Information Administration", env: "EIA_API_KEY", every: 3 * HOUR,
  what: "Oil and gas inventories, refinery runs and output, weekly",
  async run({ get, key, sleep, today }) {
    const out = [], missing = [], hist = {}, detail = {};
    for (const [series, label, scale, dp, unit, desk, sym] of EIA) {
      const j = await get(`https://api.eia.gov/v2/seriesid/${series}?api_key=${encodeURIComponent(key)}`);
      const rows = ((j && j.response && j.response.data) || []).filter((r) => num(r.value) !== null).sort((a, b) => String(b.period).localeCompare(String(a.period)));
      if (!rows.length) { missing.push(label); continue; }
      const now = num(rows[0].value) * scale, was = rows[1] ? num(rows[1].value) * scale : null, pct = unit === "%";
      out.push({ key: series, label, value: now, text: fmt(now, dp) + unit, change: was === null ? "" : moved(now - was, dp, pct ? " points" : unit.startsWith("M") ? "M" : unit, "on the week"), period: "Week to " + day(rows[0].period), desk, sym: sym || undefined, note: "" });
      hist[series] = rows.slice(0, 52).map((r) => [String(r.period).slice(0, 10), num(r.value) * scale]).reverse();
      await sleep(250);
    }
    need(out.length, "EIA returned no data for any series.");
    // A year of daily spot prices for the charts. Kept apart from the weekly numbers above, so a problem here costs only the charts.
    const t = today(), from = new Date(t.getTime() - 372 * 24 * HOUR).toISOString().slice(0, 10), noSpot = [];
    for (const [id, name, keyAs, dp] of EIA_SPOT) {
      try {
        const j = await get(`https://api.eia.gov/v2/seriesid/${id}?api_key=${encodeURIComponent(key)}&start=${from}`);
        const rows = ((j && j.response && j.response.data) || []).filter((r) => num(r.value) !== null && /^\d{4}-\d\d-\d\d/.test(String(r.period))).map((r) => [String(r.period).slice(0, 10), num(r.value)]).sort((a, b) => a[0].localeCompare(b[0])).filter((r) => r[0] >= from);
        // If the date filter was ignored and the answer was cut short, the newest day would be missing. An old series is not shown as a current one.
        if (rows.length < 30 || (t.getTime() - Date.parse(rows[rows.length - 1][0])) / (24 * HOUR) > 12) { noSpot.push(name); continue; }
        const v = rows.map((r) => r[1]), hi = Math.max(...v), lo = Math.min(...v), last = rows[rows.length - 1], tail = v.slice(-100);
        hist[keyAs] = rows;
        detail[keyAs] = { name, dp, last: last[1], lastAt: last[0], high: hi, highAt: rows[v.indexOf(hi)][0], low: lo, lowAt: rows[v.indexOf(lo)][0], avg: v.reduce((a, b) => a + b, 0) / v.length, avg100: tail.reduce((a, b) => a + b, 0) / tail.length, avgDays: tail.length, from: rows[0][0], days: rows.length };
      } catch (e) { noSpot.push(name); }
      await sleep(250);
    }
    return { readings: out, series: hist, detail, note: [missing.length ? "No data for: " + missing.join(", ") + "." : "", noSpot.length ? "No daily price history for: " + noSpot.join(", ") + "." : ""].filter(Boolean).join(" ") };
  },
};

/* ---------- FRED, St. Louis Fed: rates, the dollar, jobs and prices. Free key. */
// Rates, jobs and prices come straight from the New York Fed, the Treasury and BLS. FRED is kept for the one figure they do not publish.
// Each row: series, label, decimals, unit, how often it comes, desk, scale, and a note. Freight is the Bureau of Transportation Statistics' monthly release.
const FRED = [["DTWEXBGS", "US dollar, broad index", 2, "", "day"],
  ["WALCL", "Federal Reserve balance sheet, total assets", 2, "T", "week", "macro", 1e-6, "Everything the Federal Reserve holds, in dollars, from its weekly H.4.1 release."],
  ["TSIFRGHT", "Freight moved in the US, index", 1, "", "month", "goods", 1, "The Freight Transportation Services Index: trucks, rail, barges, pipelines and air freight together. 2000 is 100. Bureau of Transportation Statistics."],
  ["RAILFRTCARLOADSD11", "Rail freight carloads", 2, "M", "month", "goods", 1e-6, "Carloads originated on US railroads in the month, seasonally adjusted. Bureau of Transportation Statistics, from the railroads' weekly traffic reports."],
  ["RAILFRTINTERMODALD11", "Rail intermodal units", 2, "M", "month", "goods", 1e-6, "Containers and trailers moved by rail in the month, seasonally adjusted. Bureau of Transportation Statistics."],
  ["TRUCKD11", "Truck tonnage, index", 1, "", "month", "goods", 1, "Seasonally adjusted. Bureau of Transportation Statistics, from the American Trucking Associations' monthly index."]];
const fred = {
  id: "fred", name: "FRED (St. Louis Fed)", env: "FRED_API_KEY", every: 6 * HOUR,
  // The FRED API terms of use ask for this notice, a link to the terms, and a line saying use means agreeing to them.
  notice: "This product uses the FRED® API but is not endorsed or certified by the Federal Reserve Bank of St. Louis. By using these figures you agree to the FRED® API terms of use.", terms: "https://fred.stlouisfed.org/docs/api/terms_of_use.html",
  what: "The dollar index, the Fed's balance sheet, and monthly rail and truck freight",
  async run({ get, key, sleep, today }) {
    const out = [], missing = [], hist = {};
    for (const [id, label, dp, unit, kind, desk = "macro", scale = 1, about = ""] of FRED) {
      const j = await get(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${encodeURIComponent(key)}&file_type=json&sort_order=desc&limit=${kind === "yoy" ? 14 : 260}`);
      const obs = ((j && j.observations) || []).map((o) => ({ date: o.date, v: num(o.value) === null ? null : num(o.value) * scale })).filter((o) => o.v !== null);
      if (!obs.length || (kind === "yoy" && obs.length < 14)) { missing.push(label); continue; }
      // A monthly or weekly series that has stopped being published is left out, not shown as if it were the latest figure.
      if ((kind === "month" || kind === "week") && (today().getTime() - Date.parse(obs[0].date)) / (24 * HOUR) > (kind === "month" ? 200 : 30)) { missing.push(`${label} (last published ${monthOf(obs[0].date)})`); continue; }
      let now, was, period, span;
      if (kind === "yoy") { const yoy = (i) => (obs[i].v / obs[i + 12].v - 1) * 100; now = yoy(0); was = yoy(1); period = monthOf(obs[0].date); span = "on the month"; }
      else { now = obs[0].v; was = obs[1] ? obs[1].v : null; period = kind === "month" ? monthOf(obs[0].date) : kind === "week" ? "Week to " + day(obs[0].date) : day(obs[0].date); span = kind === "month" ? "on the month" : kind === "week" ? "on the week" : "on the day"; }
      out.push({ key: id, label, value: now, text: (unit === "T" ? "$" : "") + fmt(now, dp) + unit, change: was === null ? "" : unit === "T" ? moved((now - was) * 1000, 0, "B", span).replace(/(up|down) /, "$1 $") : kind === "month" && unit !== "%" && was ? moved((now / was - 1) * 100, 1, "%", span) : moved(now - was, dp, unit === "%" ? " points" : "", span), period, desk, note: about });
      if (kind !== "yoy") hist[id] = obs.map((o) => [o.date, o.v]).reverse();
      await sleep(250);
    }
    need(out.length, "FRED returned no observations for any series.");
    return { readings: out, series: hist, note: missing.length ? "No data for: " + missing.join(", ") : "" };
  },
};

/* ---------- New York Fed: the overnight rates the Fed steers and the market pays. No key. */
const NYFED = [["unsecured/effr", "Fed funds rate, effective"], ["secured/sofr", "SOFR, the overnight repo rate"]];
const nyfed = {
  id: "nyfed", name: "Federal Reserve Bank of New York", env: null, every: 6 * HOUR,
  what: "The effective fed funds rate and SOFR, daily",
  async run({ get, sleep, today }) {
    const iso = (d) => d.toISOString().slice(0, 10), end = today(), start = new Date(end.getTime() - 372 * 24 * HOUR), out = [], missing = [], hist = {};
    for (const [route, label] of NYFED) {
      const j = await get(`https://markets.newyorkfed.org/api/rates/${route}/search.json?startDate=${iso(start)}&endDate=${iso(end)}`);
      const rows = ((j && j.refRates) || []).filter((r) => num(r.percentRate) !== null).sort((a, b) => String(b.effectiveDate).localeCompare(String(a.effectiveDate)));
      if (!rows.length) { missing.push(label); continue; }
      const now = num(rows[0].percentRate), was = rows[1] ? num(rows[1].percentRate) : null, lo = num(rows[0].targetRateFrom), hi = num(rows[0].targetRateTo), vol = num(rows[0].volumeInBillions);
      out.push({ key: route, label, value: now, text: fmt(now, 2) + "%", change: was === null ? "" : moved(now - was, 2, " points", "on the day"), period: day(rows[0].effectiveDate), desk: "macro",
        note: [lo !== null && hi !== null ? `Fed target range ${fmt(lo, 2)}% to ${fmt(hi, 2)}%.` : "", vol !== null ? `Volume $${fmt(vol)}B.` : ""].filter(Boolean).join(" ") });
      hist[route] = rows.slice(0, 260).map((r) => [String(r.effectiveDate).slice(0, 10), num(r.percentRate)]).reverse();
      await sleep(250);
    }
    need(out.length, "The New York Fed returned no rates.");
    return { readings: out, series: hist, note: missing.length ? "No data for: " + missing.join(", ") : "" };
  },
};

/* ---------- US Treasury: the yield curve it publishes each afternoon, and the federal debt. No key. */
const CURVE = [["BC_3MONTH", "3-month Treasury yield"], ["BC_2YEAR", "2-year Treasury yield"], ["BC_10YEAR", "10-year Treasury yield"], ["BC_30YEAR", "30-year Treasury yield"]];
const treasury = {
  id: "treasury", name: "US Treasury", env: null, every: 6 * HOUR,
  what: "The daily Treasury yield curve and the federal debt",
  async run({ get, getText, sleep, today }) {
    const t = today(), ym = (d) => d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0"), prev = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - 1, 1));
    const days = [];
    for (const m of [ym(t), ym(prev)]) {
      const xml = await getText("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=" + m);
      for (const e of String(xml).split("<entry>").slice(1)) {
        const date = (/<d:NEW_DATE[^>]*>([^<]+)</.exec(e) || [])[1]; if (!date) continue;
        const row = { date }; for (const [tag] of CURVE) row[tag] = num((new RegExp("<d:" + tag + "[^>]*>([^<]+)<").exec(e) || [])[1]);
        days.push(row);
      }
      if (days.length >= 2) break;
      await sleep(300);
    }
    need(days.length, "The Treasury yield feed returned no days. It may have changed its format.");
    days.sort((a, b) => b.date.localeCompare(a.date));
    const now = days[0], was = days[1] || null, out = [];
    for (const [tag, label] of CURVE) if (now[tag] !== null) out.push({ key: tag, label, value: now[tag], text: fmt(now[tag], 2) + "%", change: was && was[tag] !== null ? moved(now[tag] - was[tag], 2, " points", "on the day") : "", period: day(now.date), desk: "macro", note: "" });
    if (now.BC_10YEAR !== null && now.BC_2YEAR !== null) { const s = now.BC_10YEAR - now.BC_2YEAR, ws = was && was.BC_10YEAR !== null && was.BC_2YEAR !== null ? was.BC_10YEAR - was.BC_2YEAR : null;
      out.push({ key: "curve", label: "10-year yield minus 2-year", value: s, text: (s < 0 ? "-" : "") + fmt(Math.abs(s), 2) + " points", change: ws === null ? "" : moved(s - ws, 2, " points", "on the day"), period: day(now.date), desk: "macro", note: s < 0 ? "Below zero means short rates are above long rates." : "" }); }
    let note = "";
    try {
      const j = await get("https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page[size]=2");
      const d = (j && j.data) || [], a = d[0] ? num(d[0].tot_pub_debt_out_amt) : null, b = d[1] ? num(d[1].tot_pub_debt_out_amt) : null;
      if (a !== null) out.push({ key: "debt", label: "US federal debt", value: a, text: money(a), change: b === null ? "" : moved((a - b) / 1e9, 1, "B", "on the day"), period: day(d[0].record_date), desk: "macro", note: "Total public debt outstanding." });
      else note = "The debt figure was empty.";
    } catch (e) { note = "The debt figure did not load: " + String((e && e.message) || e).slice(0, 120); }
    need(out.length, "The Treasury feed had days but no yields in them.");
    const hist = {}, asc = days.slice().reverse();
    for (const [tag] of CURVE) { const pts = asc.filter((d) => d[tag] !== null).map((d) => [String(d.date).slice(0, 10), d[tag]]); if (pts.length > 1) hist[tag] = pts; }
    return { readings: out, series: hist, note };
  },
};

/* ---------- Bureau of Labor Statistics: jobs and prices. Works with no key; a free key raises the daily limit. */
const BLS = [["LNS14000000", "US unemployment rate", "level"], ["CES0000000001", "US jobs added in the month", "jobs"], ["CUUR0000SA0", "US inflation, year on year", "yoy"], ["CUUR0000SA0L1E", "US core inflation, year on year", "yoy"], ["CES0500000003", "US hourly pay, year on year", "yoy"], ["JTS000000000000000JOL", "US job openings", "count"], ["JTS000000000000000LDL", "US layoffs and discharges in the month", "count"]];
const bls = {
  id: "bls", name: "Bureau of Labor Statistics", env: null, opt: "BLS_API_KEY", every: 12 * HOUR,
  what: "Unemployment, payrolls, inflation and pay, monthly",
  async run({ get, key, today }) {
    const y = today().getUTCFullYear(), body = { seriesid: BLS.map((s) => s[0]), startyear: String(y - 2), endyear: String(y) }; if (key) body.registrationkey = key;
    const j = await get(`https://api.bls.gov/publicAPI/${key ? "v2" : "v1"}/timeseries/data/`, { method: "POST", body: JSON.stringify(body) });
    need(j && j.status === "REQUEST_SUCCEEDED", "BLS did not accept the request: " + String((j && j.message && j.message[0]) || (j && j.status) || "no status").slice(0, 160));
    const out = [], missing = [], hist = {};
    for (const [id, label, kind] of BLS) {
      const s = ((j.Results && j.Results.series) || []).find((x) => x.seriesID === id);
      const rows = ((s && s.data) || []).filter((r) => /^M(0[1-9]|1[0-2])$/.test(r.period) && num(r.value) !== null).map((r) => ({ y: Number(r.year), m: Number(r.period.slice(1)), v: num(r.value), name: r.periodName })).sort((a, b) => b.y - a.y || b.m - a.m);
      if (!rows.length) { missing.push(label); continue; }
      const at = (yy, mm) => rows.find((r) => r.y === yy && r.m === mm) || null, before = (r) => (r.m === 1 ? at(r.y - 1, 12) : at(r.y, r.m - 1)), a = rows[0], p = before(a), period = `${a.name} ${a.y}`;
      const ym = (r) => `${r.y}-${String(r.m).padStart(2, "0")}-01`;
      if (kind === "level") hist[id] = rows.slice(0, 36).map((r) => [ym(r), r.v]).reverse();
      if (kind === "yoy") hist[id] = rows.slice(0, 24).map((r) => { const base = at(r.y - 1, r.m); return base ? [ym(r), (r.v / base.v - 1) * 100] : null; }).filter(Boolean).reverse();
      if (kind === "level") out.push({ key: id, label, value: a.v, text: fmt(a.v, 1) + "%", change: p ? moved(a.v - p.v, 1, " points", "on the month") : "", period, desk: "macro", note: "" });
      else if (kind === "count") { hist[id] = rows.slice(0, 36).map((r) => [ym(r), r.v / 1000]).reverse(); out.push({ key: id, label, value: a.v * 1000, text: fmt(a.v / 1000, 2) + "M", change: p ? moved((a.v - p.v) * 1000, 0, "", "on the month") : "", period, desk: "macro", note: "From the Job Openings and Labor Turnover Survey, seasonally adjusted." }); }
      else if (kind === "jobs") { if (!p) { missing.push(label); continue; } const d = (a.v - p.v) * 1000, pp = before(p), dp = pp ? (p.v - pp.v) * 1000 : null;
        out.push({ key: id, label, value: d, text: (d < 0 ? "-" : "+") + fmt(Math.abs(d)), change: dp === null ? "" : `after ${dp < 0 ? "-" : "+"}${fmt(Math.abs(dp))} the month before`, period, desk: "macro", note: `Total nonfarm payrolls ${fmt(a.v / 1000, 1)}M.` }); }
      else {
        // A month the agency never published (October 2025) leaves a hole a year later, so step back to the newest month that can be compared.
        const b = rows.find((r) => at(r.y - 1, r.m)); if (!b) { missing.push(`${label} (no year-earlier figures)`); continue; }
        const base = at(b.y - 1, b.m), now = (b.v / base.v - 1) * 100, bp = before(b), pb = bp ? at(bp.y - 1, bp.m) : null, was = bp && pb ? (bp.v / pb.v - 1) * 100 : null;
        out.push({ key: id, label, value: now, text: fmt(now, 1) + "%", change: was === null ? "" : moved(now - was, 1, " points", "on the month"), period: `${b.name} ${b.y}`, desk: "macro",
          note: b === a ? "" : `${a.name} ${a.y} cannot be compared: no figure was published for ${a.name} ${a.y - 1}.` });
      }
    }
    need(out.length, "BLS answered but no series had usable months.");
    // Unemployment by state for the state panels: 51 series, asked for in as few requests as the plan allows. Kept apart from the national figures.
    const detail = {}; let stateNote = "";
    try {
      const ids = Object.entries(FIPS).map(([ab, code]) => [ab, `LASST${code}0000000000003`]), size = key ? 50 : 25, by = {};
      for (let i = 0; i < ids.length; i += size) {
        const part = ids.slice(i, i + size), b2 = { seriesid: part.map((x) => x[1]), startyear: String(y - 1), endyear: String(y) }; if (key) b2.registrationkey = key;
        const r = await get(`https://api.bls.gov/publicAPI/${key ? "v2" : "v1"}/timeseries/data/`, { method: "POST", body: JSON.stringify(b2) });
        for (const [ab, id] of part) {
          const srs = ((r && r.Results && r.Results.series) || []).find((x) => x.seriesID === id), rows = ((srs && srs.data) || []).filter((d) => /^M(0[1-9]|1[0-2])$/.test(d.period) && num(d.value) !== null).sort((a, b) => Number(b.year) - Number(a.year) || b.period.localeCompare(a.period));
          if (rows.length) by[ab] = { rate: num(rows[0].value), month: `${rows[0].periodName} ${rows[0].year}`, was: rows[1] ? num(rows[1].value) : null };
        }
      }
      if (Object.keys(by).length >= 40) detail.stateJobs = { by }; else stateNote = "Unemployment by state did not come back complete.";
      // Job openings and layoffs by state, for the same panels. 102 more series, so only with a key: without one BLS allows 25 requests a day.
      if (key && detail.stateJobs) {
        const jolts = Object.entries(FIPS).flatMap(([ab, code]) => [[ab, "open", `JTS000000${code}0000000JOL`], [ab, "cut", `JTS000000${code}0000000LDL`]]);
        for (let i = 0; i < jolts.length; i += 50) {
          const part = jolts.slice(i, i + 50), r = await get("https://api.bls.gov/publicAPI/v2/timeseries/data/", { method: "POST", body: JSON.stringify({ seriesid: part.map((x) => x[2]), startyear: String(y - 1), endyear: String(y), registrationkey: key }) });
          for (const [ab, field, id] of part) {
            const srs = ((r && r.Results && r.Results.series) || []).find((x) => x.seriesID === id), rows = ((srs && srs.data) || []).filter((d) => /^M(0[1-9]|1[0-2])$/.test(d.period) && num(d.value) !== null).sort((a, b) => Number(b.year) - Number(a.year) || b.period.localeCompare(a.period));
            if (rows.length && by[ab]) by[ab][field] = { n: num(rows[0].value) * 1000, month: `${rows[0].periodName} ${rows[0].year}`, was: rows[1] ? num(rows[1].value) * 1000 : null };
          }
        }
      }
    } catch (e) { stateNote = "Unemployment by state did not load."; }
    return { readings: out, series: hist, detail, note: [missing.length ? "Left out: " + missing.join(", ") + "." : "", stateNote].filter(Boolean).join(" ") };
  },
};

/* ---------- USDA NASS Quick Stats: cattle on feed, the monthly count the livestock desk is built on. Free key. */
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
function nassRows(j) {
  return ((j && j.data) || []).map((r) => { const ref = String(r.reference_period_desc || "").toUpperCase(), m = MONTHS.findIndex((x) => new RegExp("(^|FIRST OF |END OF )" + x + "$").test(ref)); return { desc: String(r.short_desc || ""), y: Number(r.year), m, first: /FIRST OF/.test(ref), v: num(String(r.Value || "").replace(/,/g, "")), big: /1,000 OR MORE/.test(String(r.domaincat_desc || "")), st: String(r.state_alpha || ""), state: String(r.state_name || "") }; }).filter((r) => r.m >= 0 && r.v !== null && Number.isFinite(r.y));
}
/** The newest month of a set, and the same month a year earlier. Rows for the large feedlots are used when the set has them.
 *  A month can carry the total beside its parts (steers, heifers, weight groups). The total is the largest, so that is the one taken. */
function nassLatest(rows) {
  const use = rows.some((r) => r.big) ? rows.filter((r) => r.big) : rows; if (!use.length) return null;
  use.sort((a, b) => b.y - a.y || b.m - a.m || b.v - a.v); const a = use[0], b = use.find((r) => r.y === a.y - 1 && r.m === a.m && r.desc === a.desc) || null; return { a, b };
}
const nass = {
  id: "nass", name: "USDA NASS Quick Stats", env: "NASS_API_KEY", every: 12 * HOUR,
  what: "Cattle on feed, placed and sold, monthly, with the three largest feeding states",
  async run({ get, key, today, sleep }) {
    // Quick Stats answers "invalid query" when a field does not hold the value asked for, and it does not say which field.
    // "On feed" is a production practice in its records. The two other ways of asking are kept as fallbacks, tried in turn.
    const y = today().getUTCFullYear(), root = `https://quickstats.nass.usda.gov/api/api_GET/?key=${encodeURIComponent(key)}&format=JSON&commodity_desc=CATTLE&year__GE=${y - 1}`;
    const WAYS = ["&prodn_practice_desc=" + encodeURIComponent("ON FEED"), "&short_desc__LIKE=" + encodeURIComponent("%ON FEED%"), "&class_desc=" + encodeURIComponent("ON FEED")];
    let base = "", nat = null, last = null;
    for (const way of WAYS) {
      try { nat = nassRows(await get(root + way + "&agg_level_desc=NATIONAL")); base = root + way; break; }
      catch (e) { last = e; if (!/answered 400/.test(String((e && e.message) || e))) throw e; await sleep(300); }
    }
    if (!nat) throw new Error("NASS turned down all three ways of asking for cattle on feed. " + String((last && last.message) || "").slice(0, 160));
    const seen = [...new Set(nat.map((r) => r.desc))];
    const pct = (a, b) => (b ? `${a.v >= b.v ? "up" : "down"} ${fmt(Math.abs(a.v / b.v - 1) * 100, 1)}% on a year earlier` : ""), head = (v) => (v >= 1e6 ? fmt(v / 1e6, 2) + "M head" : fmt(v) + " head");
    const out = [], missing = [];
    for (const [re, label, sym, when] of [[/INVENTORY/, "US cattle on feed", "/LE", (r) => `${MONTHS[r.m][0]}${MONTHS[r.m].slice(1).toLowerCase()} 1st, ${r.y}`], [/PLACEMENTS/, "Cattle placed on feed in the month", "/GF", (r) => monthOf(`${r.y}-${String(r.m + 1).padStart(2, "0")}`)], [/SALES FOR SLAUGHTER|MARKETINGS/, "Fed cattle sold in the month", "/LE", (r) => monthOf(`${r.y}-${String(r.m + 1).padStart(2, "0")}`)]]) {
      const hit = nassLatest(nat.filter((r) => re.test(r.desc) && !/CAPACITY|OPERATIONS/.test(r.desc)));
      if (!hit) { missing.push(label); continue; }
      out.push({ key: "cof" + label, label, value: hit.a.v, text: head(hit.a.v), change: pct(hit.a, hit.b), period: when(hit.a), desk: "livestock", sym, note: hit.a.desc + (hit.a.big ? ". Feedlots of 1,000 head or more." : ".") });
    }
    need(out.length, "NASS answered but nothing matched cattle on feed. Items seen: " + (seen.slice(0, 8).join(" | ") || "none"));
    let note = missing.length ? "Left out: " + missing.join(", ") : "";
    try {
      await sleep(400);
      const st = nassRows(await get(base + "&agg_level_desc=STATE&statisticcat_desc=INVENTORY&state_alpha=NE&state_alpha=KS&state_alpha=TX"));
      for (const [ab, name] of [["TX", "Texas"], ["NE", "Nebraska"], ["KS", "Kansas"]]) { const hit = nassLatest(st.filter((r) => r.st === ab && /INVENTORY/.test(r.desc))); if (hit) out.push({ key: "cof" + ab, label: `Cattle on feed in ${name}`, value: hit.a.v, text: head(hit.a.v), change: pct(hit.a, hit.b), period: `${MONTHS[hit.a.m][0]}${MONTHS[hit.a.m].slice(1).toLowerCase()} 1st, ${hit.a.y}`, desk: "livestock", note: hit.a.desc + (hit.a.big ? ". Feedlots of 1,000 head or more." : ".") }); }
    } catch (e) { note += (note ? " " : "") + "State counts did not load: " + String((e && e.message) || e).slice(0, 120); }
    return { readings: out, note };
  },
};

/* ---------- Korvus, BlackCrown's futures terminal: the CME futures tape it already carries. Off until KORVUS_URL is set.
 * With KORVUS_KEY the keyed route hands over both boards in one call. Paid accounts are sent the live board and free
 * accounts the delayed one, the same split Korvus makes for its own members. Without the key only the delayed board is read. */
const TAPE = [["MES", "S&P 500 futures", 2, "macro", "/ES"], ["MNQ", "Nasdaq 100 futures", 2, "macro", "/NQ"], ["MYM", "Dow futures", 0, "macro", "/YM"], ["M2K", "Russell 2000 futures", 1, "macro", "/RTY"], ["CL", "WTI crude futures", 2, "energy", "/CL"], ["GC", "Gold futures", 1, "metals"], ["ZN", "10-year Treasury note futures", 3, "macro", "/ZN"], ["6E", "Euro futures", 4, "macro"],
  // Carried by Korvus for Karasu's own desks. Until Korvus has them on its feed they are simply listed as having no price.
  ["BZ", "Brent crude futures", 2, "energy", "/BZ"], ["NG", "Natural gas futures", 3, "energy", "/NG"], ["LE", "Live cattle futures", 3, "livestock", "/LE"], ["GF", "Feeder cattle futures", 3, "livestock", "/GF"], ["HE", "Lean hog futures", 3, "livestock", "/HE"],
  // Shown once Korvus streams them: add SI,HG,ZC,ZS,ZW to DATABENTO_EXTRA_ROOTS on the Korvus box.
  ["SI", "Silver futures", 3, "metals"], ["HG", "Copper futures", 4, "metals"], ["ZC", "Corn futures", 2, "crops"], ["ZS", "Soybean futures", 2, "crops"], ["ZW", "Wheat futures", 2, "crops"]];
const clock = (sec, secs) => { const d = new Date(sec * 1000), t = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit", ...(secs ? { second: "2-digit" } : {}) }).format(d), ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d); return secs ? `${t} ET` : `${day(ymd)}, ${t} ET`; };
/** One board as readings. A live price says "Live" only while that contract is trading: cattle and hogs keep far shorter
 *  hours than the index futures, so each contract is judged by its own last trade, and a quiet one shows when it last traded.
 *  A contract whose market is closed is marked closed, so the page can say so beside its last price:
 *    - nothing has traded for twenty minutes, or Korvus says the whole futures session is closed
 *    - or it has not traded at all this session, and Korvus handed over its last settlement in place of a price */
const CLOSED_AFTER = 20 * 60;
function tape(q, meta, live) {
  const out = [], missing = [], delay = Number(meta.delay_min), now = num(meta.server_ts), age = num(meta.bar_age_s), shut = meta.futures_session === "closed";
  for (const [root, label, dp, desk, sym] of TAPE) {
    const r = q[root], px = r ? num(r.price) : null, carried = Boolean(r && r.closed);
    if (px === null || (!live && !carried && !num(r.delayed_asof))) { missing.push(label); continue; }
    const pct = num(r.chg_pct), ts = num(r.ts), asof = live ? ts : num(r.delayed_asof);
    const quiet = asof !== null && now !== null && now - asof > CLOSED_AFTER + (live ? 0 : delay * 60), closed = carried || shut || quiet;
    let period, note;
    if (carried) {
      period = "Market closed. " + (/^\d{4}-\d{2}-\d{2}$/.test(String(r.session || "")) ? `Settled ${day(r.session)}` : "Last settlement");
      note = "This market has not traded yet this session. The price is its last settlement, not a live one.";
    } else {
      if (!live) period = closed ? `Market closed. Last trade ${clock(asof)}` : `${delay} min delayed, ${clock(asof)}`;
      else if (ts !== null && now !== null) period = now - ts <= 90 ? `Live, ${clock(ts, true)}` : `${closed ? "Market closed. " : ""}Last trade ${clock(ts)}`;
      // An older Korvus sends no time per contract, only when it last received any bar at all, so a quiet board is given no time.
      else period = shut ? "Market closed, last price" : age === null || age > 120 ? "Last price on the board" : now === null ? "Live" : `Live, ${clock(now - age, true)}`;
      note = (live || closed ? "" : `Delayed ${delay} minutes. `) + `Day range ${fmt(num(r.low) ?? px, dp)} to ${fmt(num(r.high) ?? px, dp)}.`;
    }
    out.push({ key: "kv" + root, label, value: px, text: fmt(px, dp), change: carried || pct === null ? "" : moved(pct, 2, "%", "on the day"), period, desk, sym: sym || undefined, note, ...(closed ? { closed: true } : {}) });
  }
  return { out, missing };
}
const korvus = {
  id: "korvus", name: "Korvus futures feed", env: "KORVUS_URL", key2: "KORVUS_KEY", volatile: true, every: ({ key2 }) => (key2 ? 3000 : 60_000),
  what: "Index, energy, livestock, metal, crop, rate and euro futures: live for paid accounts, 15 minutes delayed for free ones",
  caveats: {
    live: "CME futures prices by way of Korvus, BlackCrown's terminal for index futures traders, refreshed every few seconds. Scored news for these markets is on Korvus.",
    delayed: "These prices run 15 minutes behind the market. The paid plan shows them live. Scored news for these markets is on Korvus, BlackCrown's terminal for index futures traders.",
    only: "These prices run 15 minutes behind the market. Scored news for these markets is on Korvus, BlackCrown's terminal for index futures traders.",
  },
  more: ["https://korvus.industries", "Open Korvus"],
  async run({ get, key, key2 }) {
    const base = key.replace(/\/+$/, ""); need(/^https:\/\//.test(base), "KORVUS_URL must start with https://");
    if (!key2) {
      const j = await get(`${base}/api/quotes?symbols=${TAPE.map((t) => t[0]).join(",")}`, { timeout: 10_000 }), meta = (j && j.meta) || {};
      // This route is the one Korvus shows visitors. If it ever answers with live prices, they are not passed on as the delayed board.
      need(meta.delayed === true && Number(meta.delay_min) >= 10, "Korvus did not mark these prices as delayed, so they are not shown.");
      const d = tape((j && j.quotes) || {}, meta, false);
      need(d.out.length, "Korvus answered but had no delayed futures prices yet. Its tape needs about 15 minutes after a restart.");
      return { readings: d.out, note: ["Delayed board only: KORVUS_KEY adds live prices for paid accounts.", d.missing.length ? "No price for: " + d.missing.join(", ") : ""].filter(Boolean).join(" ") };
    }
    const j = await get(`${base}/api/feed/tape`, { timeout: 8000, headers: { "X-Karasu-Key": key2 } }), meta = (j && j.meta) || {};
    need(Number(meta.delay_min) >= 10, meta.note || "Korvus did not say how far behind its delayed board is, so nothing is shown.");
    const live = tape((j && j.live) || {}, meta, true), d = tape((j && j.delayed) || {}, meta, false);
    // A closed market with an empty board is the feed working, not failing: Korvus has nothing to show until trading resumes.
    if (!live.out.length && !d.out.length && meta.futures_session === "closed") return { readings: [], live: [], note: "The futures market is closed and Korvus has no prices on its board. They return when trading resumes." };
    need(live.out.length || d.out.length, "Korvus answered but had no futures prices yet. Its feed needs about a minute after a restart.");
    return { readings: d.out, live: live.out, note: [live.missing.length ? "No live price for: " + live.missing.join(", ") + "." : "", !d.out.length ? "The delayed board is empty: it needs 15 minutes of tape after a Korvus restart, so free accounts see no prices yet." : d.missing.length ? "No delayed price for: " + d.missing.join(", ") + "." : ""].filter(Boolean).join(" ") };
  },
};

/* ---------- World Bank: the size, growth, prices, jobs, people and trade of every country, latest year each publishes. No key. */
const WB = [["NY.GDP.MKTP.CD", "gdp"], ["NY.GDP.MKTP.KD.ZG", "growth"], ["FP.CPI.TOTL.ZG", "inflation"], ["SL.UEM.TOTL.ZS", "jobless"], ["SP.POP.TOTL", "people"], ["NE.TRD.GNFS.ZS", "trade"]];
// The map uses short country names. Where the World Bank's differs, its three-letter code says which country is meant.
const WB_NAME = { USA: "United States", BHS: "Bahamas", BIH: "Bosnia and Herz.", BRN: "Brunei", CAF: "Central African Rep.", COG: "Congo", COD: "Dem. Rep. Congo", CIV: "Côte d'Ivoire", DOM: "Dominican Rep.", EGY: "Egypt", GNQ: "Eq. Guinea", SWZ: "eSwatini", GMB: "Gambia", IRN: "Iran", KOR: "South Korea", PRK: "North Korea", KGZ: "Kyrgyzstan", LAO: "Laos", MKD: "Macedonia", RUS: "Russia", SVK: "Slovakia", SLB: "Solomon Is.", SSD: "S. Sudan", SYR: "Syria", TUR: "Turkey", VEN: "Venezuela", VNM: "Vietnam", YEM: "Yemen", PSE: "Palestine", PRI: "Puerto Rico", CZE: "Czechia", MMR: "Myanmar" };
const worldbank = {
  id: "worldbank", name: "World Bank", env: null, every: 24 * HOUR,
  what: "GDP, growth, inflation, unemployment, population and trade for every country, yearly",
  async run({ get, sleep }) {
    const by = {}, missing = []; let world = {};
    for (const [id, field] of WB) {
      let rows = [];
      try { const j = await get(`https://api.worldbank.org/v2/country/all/indicator/${id}?format=json&mrnev=1&per_page=400`); rows = (Array.isArray(j) && Array.isArray(j[1]) && j[1]) || []; } catch { /* counted as missing below */ }
      let n = 0;
      for (const r of rows) {
        const v = num(r.value), iso = String(r.countryiso3code || ""), year = String(r.date || ""); if (v === null || !iso || !/^\d{4}$/.test(year)) continue;
        if (iso === "WLD") { world[field] = [v, year]; continue; }
        const name = WB_NAME[iso] || String((r.country && r.country.value) || ""); if (!name) continue;
        (by[name] ||= {})[field] = [v, year]; n++;
      }
      if (n < 50) missing.push(id);
      await sleep(300);
    }
    need(Object.keys(by).length >= 50, "The World Bank returned too few countries to use.");
    const out = [];
    if (world.growth) out.push({ key: "wbGrowth", label: "World economy, growth in the year", value: world.growth[0], text: fmt(world.growth[0], 1) + "%", change: "", period: world.growth[1], desk: "macro", note: "Real GDP growth, all countries together." });
    if (world.inflation) out.push({ key: "wbPrices", label: "World inflation in the year", value: world.inflation[0], text: fmt(world.inflation[0], 1) + "%", change: "", period: world.inflation[1], desk: "macro", note: "Consumer prices, as the World Bank reports them for the world." });
    if (!out.length) out.push({ key: "wbCount", label: "Countries with figures", value: Object.keys(by).length, text: fmt(Object.keys(by).length), change: "", period: "Latest year each publishes", desk: "macro", note: "" });
    return { readings: out, detail: { countries: by }, note: missing.length ? "Thin or missing: " + missing.join(", ") : "" };
  },
};

/* ---------- US Census Bureau: goods trade through every US port, monthly. Key required.
   Two calls a month in the form the Census guide documents: every port's total for one month, imports then exports.
   A seaport is read by the containers that cross it, a land port by everything that does. Ports are matched by name,
   because the name is what the answer carries. A month that is not out yet answers 204 with nothing in it. */
const CENSUS = "https://api.census.gov/data/timeseries/intltrade";
const PORTS = [["la", /^LOS ANGELES,?\s+CA/i, "Los Angeles", "sea"], ["lb", /^LONG BEACH,?\s+CA/i, "Long Beach", "sea"], ["nwk", /^NEWARK,?\s+NJ/i, "Newark, New Jersey", "sea"],
  ["sav", /^SAVANNAH,?\s+GA/i, "Savannah", "sea"], ["hou", /^HOUSTON,?\s+TX/i, "Houston", "sea"], ["lrd", /^LAREDO,?\s+TX/i, "Laredo", "land"]];
// Census writes country names its own way. These are the ones the map spells differently.
const CTY = { "KOREA, SOUTH": "South Korea", "KOREA, NORTH": "North Korea", BURMA: "Myanmar", "CZECH REPUBLIC": "Czechia", TURKIYE: "Turkey", "COTE D'IVOIRE": "Côte d'Ivoire", "CONGO (KINSHASA)": "Dem. Rep. Congo", "CONGO (BRAZZAVILLE)": "Congo", "BOSNIA AND HERZEGOVINA": "Bosnia and Herz.", "DOMINICAN REPUBLIC": "Dominican Rep.", "EQUATORIAL GUINEA": "Eq. Guinea", ESWATINI: "eSwatini", SWAZILAND: "eSwatini", "CENTRAL AFRICAN REPUBLIC": "Central African Rep.", "SOUTH SUDAN": "S. Sudan", "SOLOMON ISLANDS": "Solomon Is.", "NORTH MACEDONIA": "Macedonia", "GUINEA-BISSAU": "Guinea-Bissau", "TIMOR-LESTE": "Timor-Leste" };
const census = {
  id: "census", name: "US Census Bureau", env: "CENSUS_API_KEY", every: 24 * HOUR,
  what: "Goods trade through US ports: imports, exports and containers, monthly",
  async run({ getText, key, sleep, today }) {
    const monthBack = (n) => { const t = today(); return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - n, 1)).toISOString().slice(0, 7); };
    const yearBefore = (m) => `${Number(m.slice(0, 4)) - 1}${m.slice(4)}`;
    let lean = false; // true once Census has turned down the fuller list of fields, so only the documented two are asked for
    /** One month, every port. Returns a Map of port code to its row, or null when the month is not published yet. */
    const ask = async (flow, month) => {
      const total = flow === "imports" ? "GEN_VAL_MO" : "ALL_VAL_MO";
      const call = (fields) => getText(`${CENSUS}/${flow}/porths?get=PORT,PORT_NAME,${fields}&time=${month}&key=${encodeURIComponent(key)}`);
      let text;
      if (!lean) { try { text = await call(`${total},VES_VAL_MO,CNT_VAL_MO,CNT_WGT_MO`); } catch (e) { if (!/answered 400/.test(e.message)) throw e; lean = true; } }
      if (lean) text = await call(total);
      text = String(text || "").trim(); if (!text) return null;
      let rows; try { rows = JSON.parse(text); } catch { throw new Error(/invalid key/i.test(text) ? "Census says the key is not valid. A new key only works after it is activated from the email Census sends." : "Census did not answer with data: " + text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)); }
      need(Array.isArray(rows) && rows.length > 1 && Array.isArray(rows[0]), "Census answered in a shape this feed does not know.");
      const at = Object.fromEntries(rows[0].map((h, i) => [h, i])), ports = new Map();
      need(at.PORT !== undefined && at[total] !== undefined, "Census left out the port or the value column.");
      for (const r of rows.slice(1)) {
        const row = { port: String(r[at.PORT]), name: String(r[at.PORT_NAME] ?? ""), val: num(r[at[total]]) ?? 0, box: at.CNT_VAL_MO === undefined ? null : num(r[at.CNT_VAL_MO]) ?? 0, boxKg: at.CNT_WGT_MO === undefined ? null : num(r[at.CNT_WGT_MO]) ?? 0 };
        const had = ports.get(row.port); if (!had || row.val > had.val) ports.set(row.port, row); // if a port comes back more than once, its total is the largest row
      }
      return ports;
    };
    /** The whole country: Census's own total row when it sends one, otherwise every port added up. */
    const all = (ports, f) => { const t = [...ports.values()].find((r) => r.port === "-" || /^TOTAL/i.test(r.name)); if (t && f === "val") return t.val; let n = 0; for (const r of ports.values()) if (r.port !== "-" && !/^TOTAL/i.test(r.name)) n += r[f] || 0; return n; };
    const find = (ports, re) => (ports ? [...ports.values()].find((r) => re.test(r.name)) : null) || null;

    let month = null, imp = null;
    for (let back = 1; back <= 5 && !imp; back++) { month = monthBack(back); imp = await ask("imports", month); await sleep(300); }
    need(imp, "Census has published no port figures for the last five months.");
    const exp = await ask("exports", month); await sleep(300);
    const was = yearBefore(month), impWas = await ask("imports", was); await sleep(300); const expWas = await ask("exports", was);
    const yoy = (now, then) => (then ? moved((now / then - 1) * 100, 1, "%", "on the year") : ""), period = monthOf(month), out = [], missing = [];
    const add = (key, label, value, text, change, note) => out.push({ key: "census/" + key, label, value, text, change, period, desk: "goods", note });
    add("imp", "US goods imports", all(imp, "val"), money(all(imp, "val")), impWas ? yoy(all(imp, "val"), all(impWas, "val")) : "", "Everything that entered through every US port in the month, by value.");
    if (exp) add("exp", "US goods exports", all(exp, "val"), money(all(exp, "val")), expWas ? yoy(all(exp, "val"), all(expWas, "val")) : "", "Everything that left through every US port in the month, by value.");
    if (!lean) {
      add("box", "Containerized imports, all ports", all(imp, "box"), money(all(imp, "box")), impWas ? yoy(all(imp, "box"), all(impWas, "box")) : "", "The value of imports that arrived by ship in containers.");
      const kg = all(imp, "boxKg"), kgWas = impWas ? all(impWas, "boxKg") : 0;
      if (kg) add("boxwt", "Containerized import weight, all ports", kg / 1e9, fmt(kg / 1e9, 2) + "M tonnes", yoy(kg, kgWas), "Shipping weight of containerized imports. Weight does not move with prices, so it is the cleaner measure of volume.");
    }
    for (const [id, re, label, kind] of PORTS) {
      const now = find(imp, re), then = find(impWas, re); if (!now) { missing.push(label); continue; }
      if (kind === "land" || lean) add("imp/" + id, `${label}: imports`, now.val, money(now.val), then ? yoy(now.val, then.val) : "", kind === "land" ? "A land port: trucks and rail from Mexico. All goods, by value." : "All goods through the port, by value.");
      else add("box/" + id, `${label}: containerized imports`, now.box, money(now.box), then ? yoy(now.box, then.box) : "", "The value of imports that arrived at this port by ship in containers.");
    }
    // Trade with each country, for the country panels and the Goods desk: the same two months, by country instead of by port.
    const detail = {}; let ctyNote = "";
    try {
      const cty = async (flow, m) => {
        const total = flow === "imports" ? "GEN_VAL_MO" : "ALL_VAL_MO", text = String((await getText(`${CENSUS}/${flow}/hs?get=CTY_CODE,CTY_NAME,${total}&time=${m}&key=${encodeURIComponent(key)}`)) || "").trim(); if (!text) return null;
        const rows = JSON.parse(text), at = Object.fromEntries(rows[0].map((h, i) => [h, i])), by = new Map(); need(at.CTY_CODE !== undefined && at[total] !== undefined, "no country column");
        // A country has a four-digit code. Groups such as the European Union and the world total carry other codes and are left out.
        for (const r of rows.slice(1)) { const code = String(r[at.CTY_CODE]); if (!/^[1-9]\d{3}$/.test(code)) continue; const v = num(r[at[total]]) ?? 0, had = by.get(code); if (!had || v > had.v) by.set(code, { name: String(r[at.CTY_NAME] ?? ""), v }); }
        return by;
      };
      const ci = await cty("imports", month); await sleep(300); const ce = await cty("exports", month); await sleep(300); const ciW = await cty("imports", was); await sleep(300); const ceW = await cty("exports", was);
      need(ci && ci.size >= 100, "too few countries");
      const by = {}, named = (n) => CTY[n.toUpperCase()] || n.toLowerCase().replace(/(^|[\s\-(])([a-z])/g, (m0, a, b) => a + b.toUpperCase()).replace(/ (And|Of|The) /g, (m0) => m0.toLowerCase());
      for (const [code, r] of ci) { const e = ce && ce.get(code), iw = ciW && ciW.get(code), ew = ceW && ceW.get(code); by[named(r.name)] = { imp: r.v, exp: e ? e.v : null, impWas: iw ? iw.v : null, expWas: ew ? ew.v : null }; }
      detail.trade = { month: period, by };
      for (const [code, r] of [...ci.entries()].sort((a, b) => b[1].v - a[1].v).slice(0, 3)) { const iw = ciW && ciW.get(code); add("cty/" + code, "US imports from " + named(r.name), r.v, money(r.v), iw ? yoy(r.v, iw.v) : "", "All goods, by value, counted by the country they came from."); }
    } catch (e) { ctyNote = "Trade by country did not load"; }
    return { readings: out, detail, note: [ctyNote, missing.length ? "No port by this name in the answer: " + missing.join(", ") : "", lean ? "Census turned down the container fields, so ports show all goods by value." : "", "Census revises earlier months as late filings arrive."].filter(Boolean).join(". ").replace(/\.\./g, ".") };
  },
};

export const SOURCES = [cftc, usaspending, nyfed, treasury, bls, eia, nass, korvus, fred, worldbank, census, ...MORE, ...KEYED];

/**
 * Starts the feeds. Returns:
 *   series()  the history behind those readings, for charts
 *   public()  what the terminal shows: sources that have readings. A source with two boards gives the live one only to { paid: true }
 *   status()  what the owner sees: every source, its key, last run and any error
 *   run(id)   runs one source now
 */
export function startFeeds({ env = process.env, dataDir, log = () => {}, fetchFn = globalThis.fetch, sources = SOURCES, auto = true, pause = (ms) => new Promise((r) => setTimeout(r, ms)), today = () => new Date(), now = () => Date.now() } = {}) {
  const file = path.join(dataDir, "feeds.json");
  let state = {}; try { state = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* first run */ }
  // A volatile source is a price board. It is never written to disk and never restored, so an old price cannot come back as a current one.
  const kept = () => Object.fromEntries(Object.entries(state).filter(([id]) => !(sources.find((s) => s.id === id) || {}).volatile));
  state = kept();
  const save = () => { try { fs.mkdirSync(dataDir, { recursive: true }); const tmp = file + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(kept())); fs.renameSync(tmp, file); } catch (e) { log(`[feeds] could not save: ${e.message}`); } };
  const keyOf = (s) => (s.env || s.opt ? String(env[s.env || s.opt] || "").trim() : "");
  const key2Of = (s) => (s.key2 ? String(env[s.key2] || "").trim() : "");
  const everyOf = (s) => (typeof s.every === "function" ? s.every({ key2: key2Of(s) }) : s.every);
  /** A price board that has not answered lately is hidden rather than shown as if it were current. */
  const fresh = (s) => !s.volatile || (state[s.id] && now() - state[s.id].at < Math.max(120_000, everyOf(s) * 4));
  const on = (s) => !s.env || Boolean(keyOf(s));
  const running = new Set(), timers = new Map();
  /** A key must never reach a log, the admin page or the saved file, so it is cut out of every error message. */
  const scrub = (s, text) => [key2Of(s), keyOf(s)].reduce((t, k) => t.split(k && k.length > 5 ? k : "\u0000").join("[key]"), String(text || "")).slice(0, 300);

  function getter(s, text) {
    return async (url, opts = {}) => {
      const { timeout = 25_000, ...rest } = opts;
      const r = await fetchFn(url, { ...rest, signal: AbortSignal.timeout(timeout), headers: { "User-Agent": env.SEC_USER_AGENT || "Karasu BlackCrownVxJ.LLC@outlook.com", Accept: text ? "application/xml, text/xml, */*" : "application/json", ...(opts.body ? { "Content-Type": "application/json" } : {}), ...(opts.headers || {}) } });
      if (!r.ok) { const t = await r.text().catch(() => ""); throw new Error(`${new URL(url).host} answered ${r.status}. ${t.replace(/\s+/g, " ").slice(0, 160)}`); }
      return text ? r.text() : r.json();
    };
  }
  async function run(id) {
    const s = sources.find((x) => x.id === id); if (!s) return null;
    if (!on(s)) return row(s);
    if (running.has(id)) return row(s);
    running.add(id); const prev = state[id] || {};
    try {
      const out = await s.run({ get: getter(s), getText: getter(s, true), key: keyOf(s), key2: key2Of(s), sleep: pause, today, prev: prev.keep || null });
      state[id] = { at: now(), tried: now(), ok: true, error: "", note: out.note || "", readings: out.readings, ...(out.live ? { live: out.live } : {}), ...(out.series ? { series: out.series } : {}), ...(out.detail ? { detail: out.detail } : {}), ...(out.keep ? { keep: out.keep } : {}) };
      // A board that answers every few seconds would bury the log, so it is logged when it comes up and when it goes down.
      if (!s.volatile || !prev.ok) log(`[feeds] ${id}: ${(out.live || out.readings).length} readings`);
    } catch (e) {
      state[id] = { ...prev, tried: now(), ok: false, error: scrub(s, e && e.name === "TimeoutError" ? "The source did not answer in time." : (e && e.message) || "Unknown error") };
      if (!s.volatile || prev.ok !== false) log(`[feeds] ${id} failed: ${state[id].error}`);
    } finally { running.delete(id); if (!s.volatile) save(); }
    return row(s);
  }
  function row(s) {
    const st = state[s.id] || {};
    return { id: s.id, name: s.name, what: s.what, env: s.env || "", opt: s.opt || "", optSet: Boolean(s.opt && keyOf(s)), key2: s.key2 || "", key2Set: Boolean(key2Of(s)), on: on(s), running: running.has(s.id), everyHours: everyOf(s) / HOUR, at: st.at || null, tried: st.tried || null, ok: st.ok ?? null, error: st.error || "", note: st.note || "", readings: (st.live && st.live.length ? st.live : st.readings || []).length };
  }
  function schedule(s, i) {
    if (!auto || !on(s)) return;
    let fails = 0; const every = everyOf(s);
    // A board that is down is asked again at a growing gap, up to a minute, so an outage is not hammered.
    const loop = async () => { await run(s.id); const st = state[s.id] || {}; fails = st.ok ? 0 : fails + 1; const t = setTimeout(loop, st.ok ? every : s.volatile ? Math.min(60_000, every * 2 ** Math.min(fails, 5)) : Math.min(every, HOUR / 2)); t.unref(); timers.set(s.id, t); };
    const due = ((state[s.id] && state[s.id].ok && state[s.id].at) || 0) + every - Date.now();
    const t = setTimeout(loop, s.volatile ? 1500 : Math.max(4000 + i * 5000, due)); t.unref(); timers.set(s.id, t);
  }
  sources.forEach(schedule);
  return {
    run,
    status: () => sources.map(row),
    public: ({ paid = false, only = "" } = {}) => sources.filter((s) => (!only || s.id === only) && on(s) && state[s.id] && fresh(s)).map((s) => {
      const st = state[s.id], live = paid && st.live && st.live.length ? st.live : null, readings = live || st.readings || [];
      return !readings.length ? null : { id: s.id, name: s.name, at: st.at, readings, ...(s.caveats ? { tier: live ? "live" : "delayed", caveat: s.caveats[live ? "live" : st.live && st.live.length ? "delayed" : "only"] } : {}), ...(s.notice ? { notice: s.notice, terms: s.terms } : {}), ...(s.caveat ? { caveat: s.caveat } : {}), ...(s.more ? { more: s.more } : {}) };
    }).filter(Boolean),
    /** The history behind the readings, and the fuller tables some desks draw: { series: { key: [[date, value], ...] }, detail: { name: {...} } }. */
    series: () => { const series = {}, detail = {}; for (const s of sources) if (on(s) && state[s.id] && fresh(s)) { Object.assign(series, state[s.id].series || {}); Object.assign(detail, state[s.id].detail || {}); } return { series, detail }; },
    /** What a source keeps for the server's own use and never sends to a page, such as the list ships are checked against. */
    kept: (id) => { const s = sources.find((x) => x.id === id); return (s && on(s) && state[id] && state[id].keep) || null; },
    stop: () => { for (const t of timers.values()) clearTimeout(t); timers.clear(); },
  };
}
