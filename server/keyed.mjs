// Three feeds that each wait for a free key: wildfires seen from space, trade between countries, and patents by company.
// Facts with a date and a source. No reads. Each stays off until its key is in .env.
import { HOUR, day, monthOf, num, fmt, moved, money, need } from "./feedkit.mjs";
import { csvRows, clock } from "./world.mjs";

const iso = (d) => d.toISOString().slice(0, 10);

/* ---------- NASA FIRMS: fires detected by the VIIRS instrument on the Suomi NPP satellite in the past 24 hours.
   Each detection is one pixel, about 375 m across, with a fire in it, so a large fire shows as many detections.
   Regions are rough boxes of longitude and latitude, not borders. A box can overlap another. */
const FIRE_BOXES = [
  ["west", "Western United States", [-125, 31, -102, 49]],
  ["canada", "Canada", [-141, 49, -52, 70]],
  ["amazon", "Brazil and the Amazon", [-74, -34, -34, 5]],
  ["australia", "Australia", [112, -44, 154, -10]],
  ["seasia", "Indonesia and Malaysia", [95, -11, 141, 7]],
  ["siberia", "Siberia and the Russian Far East", [60, 50, 180, 75]],
];
const inBox = (lon, lat, [w, s, e, n]) => lon >= w && lon <= e && lat >= s && lat <= n;
const firms = {
  id: "firms", name: "NASA FIRMS", env: "FIRMS_MAP_KEY", every: 3 * HOUR,
  caveat: "Satellite fire detections from NASA's Fire Information for Resource Management System. A detection is a hot pixel, not a confirmed wildfire: it can be a gas flare, a farm burn or a hot roof.",
  more: ["https://firms.modaps.eosdis.nasa.gov/", "About FIRMS"],
  what: "Fires seen from space in the past 24 hours, worldwide and in the regions that move crops, timber and power",
  async run({ getText, key }) {
    const text = await getText(`https://firms.modaps.eosdis.nasa.gov/api/area/csv/${encodeURIComponent(key)}/VIIRS_SNPP_NRT/world/1`, { timeout: 90_000, headers: { Accept: "text/csv, text/plain, */*" } });
    const rows = csvRows(text), head = (rows[0] || []).map((h) => h.trim().toLowerCase()), col = (n) => head.indexOf(n);
    need(col("latitude") >= 0 && col("longitude") >= 0, "FIRMS sent no fire data. The map key may be wrong or not active yet. It answered: " + String(text).replace(/\s+/g, " ").slice(0, 80));
    const [LAT, LON, DATE, TIME, CONF, FRP] = ["latitude", "longitude", "acq_date", "acq_time", "confidence", "frp"].map(col);
    const box = Object.fromEntries(FIRE_BOXES.map(([id]) => [id, { n: 0, high: 0 }]));
    let n = 0, high = 0, newest = 0, top = null;
    for (const f of rows.slice(1)) {
      const lat = num(f[LAT]), lon = num(f[LON]); if (lat === null || lon === null) continue;
      const conf = String(f[CONF] || "").trim().toLowerCase(), hi = conf === "h" || conf === "high" || (num(conf) !== null && num(conf) >= 80), frp = num(f[FRP]);
      const hhmm = String(f[TIME] || "").trim().padStart(4, "0"), t = Date.parse(`${String(f[DATE] || "").trim()}T${hhmm.slice(0, 2)}:${hhmm.slice(2, 4)}:00Z`);
      n++; if (hi) high++; if (Number.isFinite(t) && t > newest) newest = t;
      if (frp !== null && (!top || frp > top.frp)) top = { frp, lat, lon, t };
      for (const [id, , b] of FIRE_BOXES) if (inBox(lon, lat, b)) { box[id].n++; if (hi) box[id].high++; }
    }
    const period = newest ? "24 hours to " + clock(newest) : "Past 24 hours";
    const out = [{ key: "firms/world", label: "Fire detections worldwide", value: n, text: fmt(n), change: `${fmt(high)} high confidence`, period, desk: "hazards",
      note: "From the VIIRS instrument on the Suomi NPP satellite. Each detection is one pixel about 375 m across with a fire in it, so a large fire counts many times." }];
    for (const [id, name] of FIRE_BOXES) out.push({ key: "firms/" + id, label: "Fire detections: " + name, value: box[id].n, text: fmt(box[id].n), change: `${fmt(box[id].high)} high confidence`, period, desk: "hazards", quiet: true, note: "Counted inside a rough box around the region, not its border." });
    if (top) {
      const where = FIRE_BOXES.find(([, , b]) => inBox(top.lon, top.lat, b));
      out.push({ key: "firms/top", label: "Most intense fire detected", value: top.frp, text: fmt(top.frp, 1) + " MW", change: "", period: top.t ? clock(top.t) : period, desk: "hazards", quiet: true,
        note: `Fire radiative power, the heat the satellite measured. At ${fmt(Math.abs(top.lat), 2)}°${top.lat < 0 ? "S" : "N"}, ${fmt(Math.abs(top.lon), 2)}°${top.lon < 0 ? "W" : "E"}${where ? ", in " + where[1] : ""}.` });
    }
    return { readings: out, note: n ? "" : "FIRMS answered with no detections for the past 24 hours." };
  },
};

/* ---------- UN Comtrade: goods trade each month, as each country reports it to the United Nations.
   One call a day: four large exporters, their trade with the world and with the United States, for the six latest months
   and the same six months a year earlier. The free plan allows 500 calls a day. */
const TRADERS = { 156: "China", 276: "Germany", 392: "Japan", 410: "South Korea" };
const ym = (d) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const comtrade = {
  id: "comtrade", name: "UN Comtrade", env: "COMTRADE_API_KEY", every: 24 * HOUR,
  caveat: "Each country reports its own trade to the United Nations in US dollars. Months arrive at different times for each country, and figures can be revised.",
  more: ["https://comtradeplus.un.org/", "About UN Comtrade"],
  what: "Monthly goods exports and imports of China, Germany, Japan and South Korea, and their exports to the United States",
  async run({ get, key, today }) {
    const t = today(), months = [];
    for (let i = 1; i <= 6; i++) months.push(ym(new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() - i, 1))));
    const periods = [...months, ...months.map((p) => String(Number(p) - 100))];
    const q = new URLSearchParams({ reporterCode: Object.keys(TRADERS).join(","), partnerCode: "0,842", partner2Code: "0", flowCode: "X,M", cmdCode: "TOTAL", customsCode: "C00", motCode: "0", period: periods.join(","), includeDesc: "true" });
    const j = await get("https://comtradeapi.un.org/data/v1/get/C/M/HS?" + q.toString().replace(/%2C/g, ","), { timeout: 60_000, headers: { "Ocp-Apim-Subscription-Key": key } });
    need(j && Array.isArray(j.data), "UN Comtrade answered in a shape this feed does not know." + (j && j.error ? " " + String(j.error).slice(0, 120) : ""));
    const v = {}; // v[reporter][partner][flow][period] = dollars
    for (const r of j.data) {
      if ((r.motCode !== undefined && Number(r.motCode) !== 0) || (r.customsCode && r.customsCode !== "C00") || (r.partner2Code !== undefined && Number(r.partner2Code) !== 0)) continue; // a breakdown, not the total
      const rep = String(r.reporterCode), par = String(r.partnerCode), fl = String(r.flowCode || "").toUpperCase(), per = String(r.period || r.refPeriodId || "").slice(0, 6), val = num(r.primaryValue);
      if (!TRADERS[rep] || !["0", "842"].includes(par) || !["X", "M"].includes(fl) || !/^\d{6}$/.test(per) || val === null) continue;
      ((((v[rep] ||= {})[par] ||= {})[fl] ||= {})[per] = val);
    }
    const out = [], missing = [], yoy = (a, b) => (b ? moved((a / b - 1) * 100, 1, "%", "on a year earlier") : "");
    const label = (p) => monthOf(`${p.slice(0, 4)}-${p.slice(4)}`);
    for (const [code, country] of Object.entries(TRADERS)) {
      const w = (v[code] || {})["0"] || {}, ex = w.X || {}, im = w.M || {}, last = months.find((p) => ex[p] !== undefined);
      if (!last) { missing.push(country); continue; }
      const was = String(Number(last) - 100), bal = im[last] !== undefined ? ex[last] - im[last] : null;
      out.push({ key: `comtrade/${code}/X`, label: "Goods exports: " + country, value: ex[last], text: money(ex[last]), change: yoy(ex[last], ex[was]), period: label(last), desk: "goods",
        note: bal === null ? `As ${country} reports it to the UN.` : `As ${country} reports it to the UN. Trade ${bal >= 0 ? "surplus" : "deficit"} for the month: ${money(Math.abs(bal))}.` });
      if (im[last] !== undefined) out.push({ key: `comtrade/${code}/M`, label: "Goods imports: " + country, value: im[last], text: money(im[last]), change: yoy(im[last], im[was]), period: label(last), desk: "goods", quiet: true, note: `As ${country} reports it to the UN.` });
      const us = (((v[code] || {})["842"] || {}).X || {});
      if (us[last] !== undefined) out.push({ key: `comtrade/${code}/US`, label: `Exports to the United States: ${country}`, value: us[last], text: money(us[last]), change: yoy(us[last], us[was]), period: label(last), desk: "goods", quiet: true,
        note: `As ${country} reports it. US figures for the same trade can differ, because each side counts shipping and timing in its own way.` });
    }
    need(out.length, "UN Comtrade had no recent month for any of the four countries.");
    return { readings: out, note: missing.length ? `No month in the past six yet for: ${missing.join(", ")}.` : "" };
  },
};

/* ---------- USPTO Open Data Portal: patents granted in the past 30 days, in all and for large listed companies.
   A company is counted by the first applicant named on the patent, which for large companies is usually the company itself. */
export const PATENT_FIRMS = [["International Business Machines", "IBM", "IBM"], ["Samsung Electronics", "Samsung Electronics"], ["Apple Inc", "Apple", "AAPL"], ["QUALCOMM", "Qualcomm", "QCOM"], ["Intel Corporation", "Intel", "INTC"],
  ["Microsoft Technology Licensing", "Microsoft", "MSFT"], ["Google LLC", "Google", "GOOGL"], ["Amazon Technologies", "Amazon", "AMZN"], ["Taiwan Semiconductor Manufacturing", "TSMC", "TSM"], ["NVIDIA", "Nvidia", "NVDA"]];
const USPTO = "https://api.uspto.gov/api/v1/patent/applications/search";
const patents = {
  id: "patents", name: "USPTO Open Data Portal", env: "USPTO_API_KEY", every: 24 * HOUR,
  caveat: "Patent grants from the US Patent and Trademark Office's Open Data Portal. A company is counted by the first applicant on the patent, so patents held under another name are not counted.",
  more: ["https://data.uspto.gov/", "About the Open Data Portal"],
  what: "US patents granted in the past 30 days, in all and for large listed companies",
  async run({ get, key, sleep, today }) {
    const t = today(), from = iso(new Date(t.getTime() - 30 * 24 * HOUR)), to = iso(t), span = `30 days to ${day(t)}`, notes = [];
    /** The portal answers 404 when nothing matches, which is a count of none, not a failure. */
    const ask = async (q) => {
      const p = new URLSearchParams({ rangeFilters: `applicationMetaData.grantDate ${from}:${to}`, sort: "applicationMetaData.grantDate desc", offset: "0", limit: "1" }); if (q) p.set("q", q);
      try {
        const j = await get(`${USPTO}?${p}`, { timeout: 45_000, headers: { "X-API-KEY": key } });
        const list = (j && (j.patentFileWrapperDataBag || j.patentBag)) || [], n = num(j && (j.count ?? j.totalNumFound));
        need(n !== null || Array.isArray(j && (j.patentFileWrapperDataBag || j.patentBag)), "The patent portal answered in a shape this feed does not know.");
        const first = list[0] || null, m = first ? first.applicationMetaData || first : null;
        return { n: n ?? list.length, top: m && { title: String(m.inventionTitle || "").replace(/\s+/g, " ").trim().slice(0, 120), on: String(m.grantDate || "").slice(0, 10), no: String(m.patentNumber || "").trim() } };
      } catch (e) { if (/answered 404/.test(e.message)) return { n: 0, top: null }; throw e; }
    };
    const out = [];
    try {
      const all = await ask("");
      out.push({ key: "patents/all", label: "US patents granted", value: all.n, text: fmt(all.n), change: "", period: span, note: "Every patent the US Patent and Trademark Office granted in the period: utility, design and plant." });
    } catch (e) { notes.push("The total did not load: " + String(e.message || e).slice(0, 120)); }
    for (const [name, shown, sym] of PATENT_FIRMS) {
      await sleep(400);
      try {
        const r = await ask(`applicationMetaData.firstApplicantName:"${name}"`);
        out.push({ key: "patents/" + (sym || shown.replace(/\W+/g, "")), label: "Patents granted: " + shown, value: r.n, text: fmt(r.n), change: "", period: span, ...(sym ? { sym } : {}),
          note: r.top && r.top.title ? `Newest: ${r.top.title}${r.top.no ? ", patent " + r.top.no : ""}${r.top.on ? ", granted " + day(r.top.on) : ""}.` : "" });
      } catch (e) { notes.push(`${shown} did not load: ` + String(e.message || e).slice(0, 120)); }
    }
    need(out.length, notes.join(" ") || "The patent portal returned nothing.");
    return { readings: out, note: notes.join(" ") };
  },
};

export const KEYED = [firms, comtrade, patents];
