// More of the world, each from the body that publishes it: earthquakes, US weather warnings, the US power grid,
// central bank rates, drug and device decisions, and the US sanctions list. Facts with a date and a source. No reads.
// A reading marked quiet stays off the map's live feed: it is shown on its desk and on the Sources tab instead.
import { HOUR, day, num, fmt, moved, need, FIPS } from "./feedkit.mjs";

const pad = (n) => String(n).padStart(2, "0");
/** A moment as "Dec 6th, 2026 10:00 UTC". */
export const clock = (ms) => { const d = new Date(ms); return `${day(d)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`; };
/** Splits delimited text into rows of fields. Handles quoted fields, doubled quotes and line breaks inside quotes. */
export function csvRows(text) {
  const rows = []; let row = [], cell = "", q = false; const s = String(text || "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"') q = true; else if (c === ",") { row.push(cell); cell = ""; } else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.length > 1 || row[0] !== "") rows.push(row); row = []; } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const title = (s) => String(s || "").toLowerCase().replace(/(^|[\s\-/(.&])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Inc|Llc|Ltd|Corp|Co|Plc|Sa|Ag|Nv|Lp|Usa|Us)\b\.?/g, (m) => (/^(Usa|Us|Llc|Plc|Sa|Ag|Nv|Lp)/.test(m) ? m.toUpperCase() : m)).trim();

/* ---------- US Geological Survey: every earthquake of magnitude 4.5 and up in the last week. No key. */
const usgs = {
  id: "usgs", name: "US Geological Survey", env: null, every: HOUR / 4,
  what: "Earthquakes of magnitude 4.5 and up, worldwide, as they are located",
  async run({ get, today }) {
    const j = await get("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson");
    need(j && Array.isArray(j.features), "USGS answered in a shape this feed does not know.");
    const list = [];
    for (const f of j.features) {
      const p = f.properties || {}, c = (f.geometry && f.geometry.coordinates) || [], mag = num(p.mag), t = num(p.time), lon = num(c[0]), lat = num(c[1]);
      if ((p.type && p.type !== "earthquake") || mag === null || t === null || lon === null || lat === null) continue; // a quarry blast is not an earthquake
      list.push({ id: String(f.id || t), mag, place: String(p.place || "").slice(0, 90), t, ll: [Math.round(lon * 1000) / 1000, Math.round(lat * 1000) / 1000], depth: num(c[2]), url: /^https:\/\/earthquake\.usgs\.gov\//.test(p.url || "") ? p.url : "", tsunami: p.tsunami === 1, alert: typeof p.alert === "string" ? p.alert : "" });
    }
    list.sort((a, b) => b.t - a.t);
    const top = list.slice().sort((a, b) => b.mag - a.mag || b.t - a.t)[0], big = list.filter((q) => q.mag >= 6).length;
    const out = [{ key: "usgs/count", label: "Earthquakes of magnitude 4.5 or more", value: list.length, text: fmt(list.length), change: big ? `${big} of magnitude 6 or more` : "none of magnitude 6 or more", period: "7 days to " + day(today()), desk: "hazards", quiet: true, note: "Located by the US Geological Survey and its partner networks. The newest can still be revised as more stations report." }];
    if (top) out.push({ key: "usgs/top", label: "Strongest in the past 7 days", value: top.mag, text: "Magnitude " + fmt(top.mag, 1), change: "", period: clock(top.t), desk: "hazards", quiet: true, note: (top.place || "Location not named") + (top.depth !== null ? `, ${fmt(top.depth)} km deep.` : ".") });
    return { readings: out, detail: { quakes: { at: num(j.metadata && j.metadata.generated) || today().getTime(), list: list.slice(0, 250) } }, note: "" };
  },
};

/* ---------- National Weather Service: the warnings in force that close ports, freeze crops and strain the grid. No key.
   Most of these are issued for forecast zones, not drawn as shapes, so they are counted by state. Marine zones are left out. */
const NWS_EVENTS = /Hurricane|Typhoon|Tropical Storm|Storm Surge|Tsunami|Blizzard|Ice Storm|Winter Storm Warning|Extreme Cold|Hard Freeze|Freeze Warning|Extreme Heat|Excessive Heat|Red Flag|High Wind Warning|Extreme Wind/i;
const SEV = { Extreme: 3, Severe: 2, Moderate: 1 };
const nws = {
  id: "nws", name: "National Weather Service", env: null, every: HOUR / 2,
  what: "US weather warnings in force: hurricanes, freezes, blizzards, heat and high wind",
  async run({ get, today }) {
    const j = await get("https://api.weather.gov/alerts/active?status=actual", { headers: { Accept: "application/geo+json" }, timeout: 40_000 });
    need(j && Array.isArray(j.features), "The National Weather Service answered in a shape this feed does not know.");
    const by = {}, events = {};
    for (const f of j.features) {
      const p = f.properties || {}, ev = String(p.event || "");
      if (!NWS_EVENTS.test(ev) || p.messageType === "Cancel" || (p.status && p.status !== "Actual")) continue;
      const ugc = ((p.geocode && p.geocode.UGC) || []).map(String), states = new Set();
      for (const z of ugc) { const m = /^([A-Z]{2})[CZ]\d{3}$/.exec(z); if (m && FIPS[m[1]]) states.add(m[1]); }
      const ends = Date.parse(p.ends || p.expires || "") || 0;
      for (const ab of states) {
        const e = ((by[ab] ||= {})[ev] ||= { event: ev, n: 0, zones: new Set(), ends: 0, sev: 0 });
        e.n++; for (const z of ugc) if (z.startsWith(ab)) e.zones.add(z); if (ends > e.ends) e.ends = ends; e.sev = Math.max(e.sev, SEV[p.severity] || 0);
        (events[ev] ||= new Set()).add(ab);
      }
    }
    const at = Date.parse(j.updated || "") || today().getTime(), out = {};
    for (const [ab, m] of Object.entries(by)) out[ab] = Object.values(m).map((e) => ({ event: e.event, n: e.n, zones: e.zones.size, ends: e.ends || null, sev: e.sev })).sort((a, b) => b.sev - a.sev || b.zones - a.zones);
    const n = Object.keys(out).length, top = Object.entries(events).map(([ev, s]) => [ev, s.size]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    return { readings: [{ key: "nws/states", label: "States with a major weather warning in force", value: n, text: fmt(n), change: "", period: clock(at), desk: "hazards", quiet: true,
      note: (top.length ? top.map(([ev, c]) => `${ev} in ${c} ${c === 1 ? "state" : "states"}`).join(", ") + ". " : "") + "Counts hurricane, winter storm, freeze, heat, fire weather and high wind warnings on land in the 50 states and Washington DC. Warnings over open water are left out." }],
      detail: { alerts: { at, by: out } }, note: "" };
  },
};

/* ---------- EIA Hourly Electric Grid Monitor: how much power each grid region is drawing, and reactors that are down.
   Uses the same EIA key as the oil and gas feed. Hours are the ones the grid operators have reported: the newest can be an hour or two behind. */
const GRID = [["US48", "Lower 48 states"], ["ERCO", "Texas (ERCOT)"], ["PJM", "PJM, Mid-Atlantic to Chicago"], ["MISO", "MISO, Midwest to Louisiana"], ["CISO", "California (CAISO)"], ["NYIS", "New York"], ["ISNE", "New England"], ["SWPP", "Southwest Power Pool, the Plains"]];
const grid = {
  id: "grid", name: "EIA Hourly Electric Grid Monitor", env: "EIA_API_KEY", every: HOUR,
  what: "Electricity demand by grid region each hour, and US nuclear capacity that is offline",
  async run({ get, key, sleep }) {
    const k = encodeURIComponent(key), out = [], hist = {}, missing = [], notes = [];
    const hr = (p) => Date.parse(String(p).slice(0, 13) + ":00:00Z");
    try {
      const j = await get(`https://api.eia.gov/v2/electricity/rto/region-data/data/?api_key=${k}&frequency=hourly&data[0]=value${GRID.map(([id]) => "&facets[respondent][]=" + id).join("")}&facets[type][]=D&facets[type][]=DF&sort[0][column]=period&sort[0][direction]=desc&length=3200`, { timeout: 40_000 });
      const rows = ((j && j.response && j.response.data) || []).map((r) => ({ id: String(r.respondent), type: String(r.type), t: hr(r.period), v: num(r.value) })).filter((r) => Number.isFinite(r.t) && r.v !== null && r.v > 0);
      for (const [id, name] of GRID) {
        const d = rows.filter((r) => r.id === id && r.type === "D").sort((a, b) => b.t - a.t), now = d[0];
        if (!now) { missing.push(name); continue; }
        const was = d.find((r) => r.t === now.t - 24 * HOUR), fc = rows.find((r) => r.id === id && r.type === "DF" && r.t === now.t), week = d.filter((r) => r.t > now.t - 168 * HOUR), peak = week.reduce((a, b) => (b.v > a.v ? b : a), now);
        out.push({ key: "grid/" + id, label: "Power demand: " + name, value: now.v / 1000, text: fmt(now.v / 1000, 1) + " GW", change: was ? moved((now.v / was.v - 1) * 100, 1, "%", "on the same hour a day earlier") : "", period: "Hour to " + clock(now.t + HOUR), desk: "energy", quiet: id !== "US48",
          note: [fc ? `Day-ahead forecast for the hour: ${fmt(fc.v / 1000, 1)} GW.` : "", week.length > 48 ? `Highest hour in the past week: ${fmt(peak.v / 1000, 1)} GW, ${clock(peak.t + HOUR)}.` : ""].filter(Boolean).join(" ") });
        hist["grid/" + id] = week.map((r) => [new Date(r.t).toISOString().slice(0, 13), r.v / 1000]).reverse();
      }
    } catch (e) { notes.push("Grid demand did not load: " + String(e.message || e).slice(0, 120)); }
    await sleep(300);
    try {
      const j = await get(`https://api.eia.gov/v2/nuclear-outages/us-nuclear-outages/data/?api_key=${k}&frequency=daily&data[0]=capacity&data[1]=outage&data[2]=percentOutage&sort[0][column]=period&sort[0][direction]=desc&length=400`);
      const rows = ((j && j.response && j.response.data) || []).map((r) => ({ d: String(r.period).slice(0, 10), cap: num(r.capacity), off: num(r.outage), pct: num(r.percentOutage) })).filter((r) => /^\d{4}-\d\d-\d\d$/.test(r.d) && r.off !== null).sort((a, b) => b.d.localeCompare(a.d));
      if (rows.length) {
        const a = rows[0], b = rows[1], pct = a.pct !== null ? a.pct : a.cap ? (a.off / a.cap) * 100 : null;
        out.push({ key: "grid/nuclear", label: "US nuclear capacity offline", value: a.off / 1000, text: fmt(a.off / 1000, 1) + " GW", change: b ? moved((a.off - b.off) / 1000, 1, " GW", "on the day") : "", period: day(a.d), desk: "energy",
          note: (pct !== null && a.cap ? `${fmt(pct, 1)}% of the ${fmt(a.cap / 1000, 1)} GW reactor fleet. ` : "") + "From the Nuclear Regulatory Commission's daily reactor status report, as EIA publishes it." });
        hist["grid/nuclear"] = rows.slice(0, 365).map((r) => [r.d, r.off / 1000]).reverse();
      } else missing.push("nuclear outages");
    } catch (e) { notes.push("Nuclear outages did not load: " + String(e.message || e).slice(0, 120)); }
    need(out.length, notes.join(" ") || "EIA returned no grid data.");
    return { readings: out, series: hist, note: [missing.length ? "No data for: " + missing.join(", ") + "." : "", ...notes].filter(Boolean).join(" ") };
  },
};

/* ---------- Bank for International Settlements: the policy rate of each central bank, daily. No key.
   The answer has no header row. Its second field is the area, its eleventh the day and its twelfth the rate. */
const BANKS = { US: ["United States", "Federal Reserve"], XM: ["Euro area", "European Central Bank"], GB: ["United Kingdom", "Bank of England"], JP: ["Japan", "Bank of Japan"], CN: ["China", "People's Bank of China"], CA: ["Canada", "Bank of Canada"], CH: ["Switzerland", "Swiss National Bank"], AU: ["Australia", "Reserve Bank of Australia"], IN: ["India", "Reserve Bank of India"], BR: ["Brazil", "Central Bank of Brazil"], MX: ["Mexico", "Bank of Mexico"], KR: ["South Korea", "Bank of Korea"],
  SE: ["Sweden"], NO: ["Norway"], DK: ["Denmark"], NZ: ["New Zealand"], ZA: ["South Africa"], TR: ["Turkey"], RU: ["Russia"], ID: ["Indonesia"], SA: ["Saudi Arabia"], PL: ["Poland"], CZ: ["Czechia"], HU: ["Hungary"], IL: ["Israel"], CL: ["Chile"], CO: ["Colombia"], PE: ["Peru"], PH: ["Philippines"], TH: ["Thailand"], MY: ["Malaysia"], IS: ["Iceland"], RO: ["Romania"], RS: ["Serbia"] };
const rate = (v) => (Math.abs(v * 100 - Math.round(v * 100)) < 1e-9 ? fmt(v, 2) : fmt(v, 3)) + "%";
const bis = {
  id: "bis", name: "Bank for International Settlements", env: null, every: 12 * HOUR,
  caveat: "Policy rates as the Bank for International Settlements compiles them from each central bank's own announcements.", more: ["https://data.bis.org/topics/CBPOL", "About the series"],
  what: "The policy rate of each major central bank, and when it last moved",
  async run({ getText }) {
    const text = await getText(`https://stats.bis.org/api/v1/data/WS_CBPOL/D.${Object.keys(BANKS).join("+")}?lastNObservations=300&format=csv`, { timeout: 60_000, headers: { Accept: "text/csv, */*" } });
    const by = {};
    for (const f of csvRows(text)) {
      let di = 10; if (!/^\d{4}-\d\d-\d\d$/.test(f[di] || "")) di = f.findIndex((x) => /^\d{4}-\d\d-\d\d$/.test(x));
      const area = BANKS[f[1]] ? f[1] : f.find((x) => BANKS[x]), v = di < 0 ? null : num(f[di + 1]);
      if (!area || di < 0 || v === null) continue;
      (by[area] ||= []).push([f[di], v]);
    }
    need(Object.keys(by).length >= 5, "The BIS answer held too few central banks to use.");
    const out = [], policy = {};
    for (const [code, [country, bank]] of Object.entries(BANKS)) {
      const s = (by[code] || []).sort((a, b) => a[0].localeCompare(b[0])); if (!s.length) continue;
      const last = s[s.length - 1]; let i = s.length - 1; while (i > 0 && s[i - 1][1] === last[1]) i--;
      const was = i > 0 ? s[i - 1][1] : null, since = i > 0 ? s[i][0] : null, first = s[0][0];
      policy[country] = { rate: last[1], asOf: last[0], was, since, first };
      if (bank) out.push({ key: "bis/" + code, label: "Policy rate: " + bank, value: last[1], text: rate(last[1]), change: was === null ? `no change since before ${day(first)}` : `${last[1] > was ? "raised" : "cut"} from ${rate(was)} on ${day(since)}`, period: day(last[0]), desk: "macro",
        note: code === "US" ? "The middle of the Federal Reserve's target range." : "" });
    }
    need(out.length, "The BIS answer held none of the central banks this feed shows.");
    return { readings: out, detail: { policy: { by: policy } }, note: "" };
  },
};

/* ---------- openFDA: new drug approvals, device approvals, and the most serious recalls. Works with no key.
   A company is tied to its ticker only where the name on the application is one of the large names below. */
export const FDA_FIRMS = [[/PFIZER/, "PFE"], [/\bLILLY\b/, "LLY"], [/MERCK SHARP/, "MRK"], [/ABBVIE/, "ABBV"], [/AMGEN/, "AMGN"], [/GILEAD/, "GILD"], [/BRISTOL/, "BMY"], [/JANSSEN|JOHNSON (AND|&) JOHNSON/, "JNJ"], [/NOVARTIS/, "NVS"], [/NOVO NORDISK/, "NVO"], [/ASTRAZENECA/, "AZN"], [/SANOFI|GENZYME/, "SNY"], [/GLAXO|\bGSK\b|\bVIIV\b/, "GSK"], [/REGENERON/, "REGN"], [/VERTEX PHARM/, "VRTX"], [/MODERNA/, "MRNA"], [/BIOGEN/, "BIIB"], [/TAKEDA/, "TAK"], [/\bTEVA\b/, "TEVA"], [/VIATRIS|MYLAN/, "VTRS"],
  [/ABBOTT/, "ABT"], [/MEDTRONIC/, "MDT"], [/BOSTON SCIENTIFIC/, "BSX"], [/EDWARDS LIFESCIENCES/, "EW"], [/INTUITIVE SURGICAL/, "ISRG"], [/STRYKER/, "SYK"], [/BECTON/, "BDX"], [/DEXCOM/, "DXCM"], [/INSULET/, "PODD"], [/BAXTER/, "BAX"], [/ZIMMER/, "ZBH"], [/ALNYLAM/, "ALNY"], [/INCYTE/, "INCY"], [/JAZZ PHARM/, "JAZZ"], [/NEUROCRINE/, "NBIX"], [/BIOMARIN/, "BMRN"], [/EXELIXIS/, "EXEL"], [/UNITED THERAP/, "UTHR"], [/\bIONIS\b/, "IONS"], [/SAREPTA/, "SRPT"], [/MADRIGAL/, "MDGL"], [/AXSOME/, "AXSM"], [/INSMED/, "INSM"], [/AMNEAL/, "AMRX"], [/PERRIGO/, "PRGO"], [/ORGANON/, "OGN"]];
const symOf = (firm) => { const u = String(firm || "").toUpperCase(); const hit = FDA_FIRMS.find(([re]) => re.test(u)); return hit ? hit[1] : undefined; };
const ymd = (s) => { const m = /^(\d{4})-?(\d\d)-?(\d\d)/.exec(String(s || "")); return m ? `${m[1]}-${m[2]}-${m[3]}` : ""; };
const fda = {
  id: "fda", name: "US Food and Drug Administration (openFDA)", env: null, opt: "OPENFDA_API_KEY", every: 12 * HOUR,
  caveat: "From openFDA, which republishes FDA records and can run days behind them. Not for medical decisions.", more: ["https://open.fda.gov/terms/", "openFDA terms"],
  what: "New drug and device approvals and the most serious recalls, by company",
  async run({ get, key, sleep, today }) {
    const t = today(), DAYS = 45, from = new Date(t.getTime() - DAYS * 24 * HOUR), iso = (d) => d.toISOString().slice(0, 10), flat = (d) => iso(d).replace(/-/g, ""), k = key ? "&api_key=" + encodeURIComponent(key) : "";
    const span = `${DAYS} days to ${day(t)}`, out = [], notes = [];
    /** openFDA answers 404 when nothing matches, which is an empty list, not a failure. */
    const ask = async (url) => { try { const j = await get(url, { timeout: 60_000 }); return (j && j.results) || []; } catch (e) { if (/answered 404/.test(e.message)) return []; throw e; } };
    try {
      const apps = await ask(`https://api.fda.gov/drug/drugsfda.json?search=submissions.submission_status_date:[${flat(from)}+TO+${flat(t)}]&limit=1000${k}`), news = []; let generics = 0;
      for (const a of apps) {
        const app = String(a.application_number || ""), orig = (a.submissions || []).find((s) => s.submission_type === "ORIG" && s.submission_status === "AP" && ymd(s.submission_status_date) >= iso(from));
        if (!orig) continue; // a label change or other supplement is not a new approval
        if (/^ANDA/.test(app)) { generics++; continue; }
        if (!/^(NDA|BLA)/.test(app)) continue;
        const p = (a.products || [])[0] || {}, ing = (p.active_ingredients || []).map((x) => title(x.name)).filter(Boolean).slice(0, 3).join(", ");
        news.push({ on: ymd(orig.submission_status_date), app, firm: String(a.sponsor_name || ""), brand: title(p.brand_name || "") || app, ing, cls: String(orig.submission_class_code_description || "").replace(/^Type \d+\s*-\s*/i, ""), fast: orig.review_priority === "PRIORITY" });
      }
      news.sort((a, b) => b.on.localeCompare(a.on));
      out.push({ key: "fda/new", label: "New drugs approved", value: news.length, text: fmt(news.length), change: "", period: span, desk: "health", note: "Original approvals of new drug and biologic applications. Label changes and other supplements are not counted." },
        { key: "fda/generic", label: "Generic drugs approved", value: generics, text: fmt(generics), change: "", period: span, desk: "health", note: "Original approvals of abbreviated applications." });
      for (const n of news.slice(0, 8)) out.push({ key: "fda/" + n.app, label: "Approved: " + n.brand, text: title(n.firm), change: "", period: day(n.on), desk: "health", sym: symOf(n.firm), note: [n.ing, n.cls, n.fast ? "Priority review" : "", "Application " + n.app].filter(Boolean).join(". ") + "." });
    } catch (e) { notes.push("Drug approvals did not load: " + String(e.message || e).slice(0, 120)); }
    await sleep(300);
    for (const [kind, word] of [["drug", "drug"], ["device", "device"]]) {
      try {
        const rows = (await ask(`https://api.fda.gov/${kind}/enforcement.json?search=report_date:[${flat(from)}+TO+${flat(t)}]+AND+classification:%22Class+I%22&limit=100${k}`)).filter((r) => r.classification === "Class I").map((r) => ({ on: ymd(r.report_date), firm: String(r.recalling_firm || ""), why: String(r.reason_for_recall || "").replace(/\s+/g, " ").trim(), id: String(r.recall_number || "") })).filter((r) => r.on).sort((a, b) => b.on.localeCompare(a.on));
        out.push({ key: `fda/${kind}recalls`, label: `Most serious ${word} recalls`, value: rows.length, text: fmt(rows.length), change: "", period: span, desk: "health", note: "Class I: the FDA's label for a product that could cause serious harm or death." });
        const seen = new Set();
        for (const r of rows) { if (seen.has(r.firm) || seen.size >= 3) continue; seen.add(r.firm); out.push({ key: `fda/${kind}/${r.id || r.on + r.firm}`, label: `Class I ${word} recall`, text: title(r.firm), change: "", period: day(r.on), desk: "health", sym: symOf(r.firm), note: r.why.slice(0, 220) + (r.why.length > 220 ? "..." : "") }); }
      } catch (e) { notes.push(`${title(word)} recalls did not load: ` + String(e.message || e).slice(0, 120)); }
      await sleep(300);
    }
    try {
      const rows = (await ask(`https://api.fda.gov/device/pma.json?search=decision_date:[${iso(from)}+TO+${iso(t)}]+AND+decision_code:APPR&limit=200${k}`)).filter((r) => !String(r.supplement_number || "").trim()).map((r) => ({ on: ymd(r.decision_date), firm: String(r.applicant || ""), name: title(r.trade_name || r.generic_name || ""), id: String(r.pma_number || "") })).filter((r) => r.on).sort((a, b) => b.on.localeCompare(a.on));
      out.push({ key: "fda/pma", label: "High-risk devices approved", value: rows.length, text: fmt(rows.length), change: "", period: span, desk: "health", note: "Original premarket approvals, the FDA's route for the highest-risk devices. Supplements are not counted." });
      for (const r of rows.slice(0, 4)) out.push({ key: "fda/pma/" + r.id, label: "Device approved: " + (r.name || r.id), text: title(r.firm), change: "", period: day(r.on), desk: "health", sym: symOf(r.firm), note: "Premarket approval " + r.id + "." });
    } catch (e) { notes.push("Device approvals did not load: " + String(e.message || e).slice(0, 120)); }
    need(out.length, notes.join(" ") || "openFDA returned nothing.");
    return { readings: out, note: notes.join(" ") };
  },
};

/* ---------- US Treasury, Office of Foreign Assets Control: the sanctions list. No key.
   The file has no header row and writes an empty field as -0-. A ship's IMO and MMSI numbers sit in its remarks.
   What was added is found by comparing with the list as it stood on the last run, so it is known only from the first run on. */
const ofac = {
  id: "ofac", name: "US Treasury, Office of Foreign Assets Control", env: null, every: 6 * HOUR,
  what: "The US sanctions list: what was added, and which ships are on it",
  async run({ getText, today, prev }) {
    const text = await getText("https://www.treasury.gov/ofac/downloads/sdn.csv", { timeout: 90_000, headers: { Accept: "text/csv, text/plain, */*" } });
    const nul = (v) => { const s = String(v ?? "").trim(); return s === "-0-" ? "" : s; }, rows = csvRows(text).filter((f) => f.length >= 12 && /^\d+$/.test(f[0].trim()));
    need(rows.length > 1000, "The sanctions list came back too short to be the whole list.");
    const now = today().toISOString().slice(0, 10), ids = [], imo = {}, mmsi = {}, byId = new Map(); let ships = 0;
    for (const f of rows) {
      const id = Number(f[0]), name = nul(f[1]), type = nul(f[2]).toLowerCase() || "entity", program = nul(f[3]), remarks = nul(f[11]);
      ids.push(id); byId.set(id, { name, type, program });
      if (type !== "vessel") continue; ships++;
      const a = /IMO (\d{7})\b/.exec(remarks), b = /MMSI (\d{9})\b/.exec(remarks);
      if (a) imo[a[1]] = [name, program]; if (b) mmsi[b[1]] = [name, program];
    }
    const had = prev && Array.isArray(prev.ids) ? new Set(prev.ids) : null, since = (prev && prev.since) || now;
    let added = ((prev && prev.added) || []).filter((a) => (Date.parse(now) - Date.parse(a.on)) / (24 * HOUR) <= 30);
    if (had) for (const id of ids) if (!had.has(id)) { const r = byId.get(id); added.push({ on: now, name: r.name.slice(0, 80), type: r.type, program: r.program.slice(0, 60) }); }
    added = added.slice(-600);
    const progs = {}; for (const a of added) for (const p of a.program.split(/\]\s*\[|;\s*/)) { const q = p.replace(/[[\]]/g, "").trim(); if (q) progs[q] = (progs[q] || 0) + 1; }
    const top = Object.entries(progs).sort((a, b) => b[1] - a[1]).slice(0, 3), newShips = added.filter((a) => a.type === "vessel").length, period = day(now);
    const out = [{ key: "ofac/ships", label: "Ships on the US sanctions list", value: ships, text: fmt(ships), change: newShips ? `${fmt(newShips)} added since ${day(since)}` : "", period, desk: "energy", quiet: true, note: "Vessels named on the Specially Designated Nationals list. Ships on the map are checked against it by IMO number and by MMSI." },
      { key: "ofac/added", label: "Added to the US sanctions list", value: added.length, text: fmt(added.length) + (added.length === 1 ? " name" : " names"), change: "", period: had ? `Past 30 days, watched since ${day(since)}` : `Watching from ${day(since)}`, desk: "macro", note: had ? (top.length ? "Most under: " + top.map(([p, c]) => `${p} (${c})`).join(", ") + "." : "Nothing new since the list was last read.") : "The first reading of the list. Additions are counted from the next one." },
      { key: "ofac/all", label: "Names on the US sanctions list", value: rows.length, text: fmt(rows.length), change: "", period, note: "People, companies, ships and aircraft on the Specially Designated Nationals list." }];
    return { readings: out, detail: { sanctions: { at: today().getTime(), since, added: added.slice(-40).reverse() } }, keep: { ids, since, added, imo, mmsi }, note: "" };
  },
};

export const MORE = [usgs, nws, grid, bis, fda, ofac];
