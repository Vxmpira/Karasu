// Company sites for the map: puts each listed company at the city of the business address it files with the SEC.
// Pure logic, no network. The city coordinates come from server/geo/places.json, which scripts/build-hq.mjs builds once
// from GeoNames (cities of 1,000 people or more, CC BY 4.0). A company whose city is not in that list is left off the map
// and counted, never guessed. A pin marks the middle of the city, not the street address.
import fs from "node:fs";

// "Saint Louis", "St. Louis" and "ST LOUIS" all become "st louis"
export function normCity(s) {
  let t = String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[.'’,]/g, "").replace(/[-/]/g, " ").replace(/\s+/g, " ").trim();
  t = t.split(" ").map((w) => ({ saint: "st", sainte: "ste", fort: "ft", mount: "mt", mt: "mt", township: "twp" }[w] || w)).join(" ");
  if (t === "new york city" || t === "nyc") t = "new york";
  return t;
}

// SEC country names ("Korea, Republic Of", "Ontario, Canada", "Virgin Islands, British") to two-letter codes, using the name table in places.json
const ALIAS = { "korea republic of": "KR", "republic of korea": "KR", korea: "KR", "taiwan province of china": "TW", "hong kong": "HK", macau: "MO", macao: "MO",
  "virgin islands british": "VG", "british virgin islands": "VG", "russian federation": "RU", "viet nam": "VN", england: "GB", scotland: "GB", wales: "GB", "united kingdom": "GB",
  "iran islamic republic of": "IR", "netherlands antilles": "CW", "cayman islands": "KY", "bahamas": "BS", "china": "CN", "czech republic": "CZ", "turkey": "TR" };
export function countryCode(desc, names) {
  const t = normCity(desc).replace(/\s+/g, " ");
  if (!t) return null;
  if (ALIAS[t]) return ALIAS[t];
  if (names[t]) return names[t];
  const parts = t.split(/\s*,\s*|\s{2,}/);
  const raw = String(desc).toLowerCase().split(",").map((x) => normCity(x));
  for (const p of [raw.slice().reverse().join(" "), raw[raw.length - 1], raw[0]]) { if (ALIAS[p]) return ALIAS[p]; if (names[p]) return names[p]; }
  return parts.length > 1 && names[parts[parts.length - 1]] ? names[parts[parts.length - 1]] : null;
}

// companies: the companies.json shape ({fields, rows}). places: the places.json shape ({us, world, names}).
// Returns { rows: [[symbol, lon, lat]], placed, missed, missedUS }.
export function buildSites(companies, places) {
  const f = companies.fields, iS = f.indexOf("s"), iSt = f.indexOf("st"), iCity = f.indexOf("city"), iC = f.indexOf("c");
  const rows = []; let missed = 0, missedUS = 0;
  for (const r of companies.rows) {
    const city = r[iCity]; if (!city) continue;
    const n = normCity(city), st = r[iSt];
    let ll = null;
    if (st) { ll = places.us[n + "|" + st] || null; if (!ll) missedUS++; }
    else { const cc = countryCode(r[iC], places.names || {}); if (cc) ll = places.world[n + "|" + cc] || null; }
    if (ll) rows.push([r[iS], ll[0], ll[1]]); else missed++;
  }
  return { rows, placed: rows.length, missed, missedUS };
}

// The served list is rebuilt when the company list changes on disk, so a fresh SEC run moves the pins with it.
export function siteCache(placesFile) {
  let places = null, key = "", out = null;
  return function view(companiesFile) {
    if (!places) places = JSON.parse(fs.readFileSync(placesFile, "utf8"));
    const st = fs.statSync(companiesFile), k = companiesFile + "|" + st.mtimeMs + "|" + st.size;
    if (k !== key) {
      const b = buildSites(JSON.parse(fs.readFileSync(companiesFile, "utf8")), places);
      out = { asof: new Date(st.mtimeMs).toISOString().slice(0, 10), src: places.src, fields: ["s", "lon", "lat"], rows: b.rows, placed: b.placed, missed: b.missed };
      key = k;
    }
    return out;
  };
}
