// Small helpers every feed shares: dates as the terminal writes them, numbers, and the wording of a change.
export const HOUR = 3_600_000;
export const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-21" or a Date becomes "Nov 21st, 2026". Read as a calendar date, never shifted by a time zone. */
export function day(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(typeof v === "string" ? v : new Date(v).toISOString());
  if (!m) return String(v);
  const n = Number(m[3]), s = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `${MON[Number(m[2]) - 1]} ${n}${s}, ${m[1]}`;
}
export const monthOf = (v) => { const m = /^(\d{4})-(\d{2})/.exec(v); return m ? `${MON[Number(m[2]) - 1]} ${m[1]}` : String(v); };
export const num = (v) => { if (v === null || v === undefined || v === "" || v === ".") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
export const fmt = (n, dp = 0) => n.toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });
/** "up 1.2", "down 0.4" or "unchanged", with a unit and a span such as "on the week". */
export function moved(d, dp, unit, span) {
  if (d === null || !Number.isFinite(d)) return "";
  const a = Math.abs(d); if (Number(a.toFixed(dp)) === 0) return `unchanged ${span}`;
  return `${d > 0 ? "up" : "down"} ${fmt(a, dp)}${unit} ${span}`;
}
export const money = (n) => { const a = Math.abs(n); return (n < 0 ? "-" : "") + "$" + (a >= 1e12 ? fmt(a / 1e12, 2) + "T" : a >= 1e9 ? fmt(a / 1e9, a >= 1e10 ? 1 : 2) + "B" : a >= 1e6 ? fmt(a / 1e6, a >= 1e8 ? 0 : 1) + "M" : fmt(a)); };
export const need = (cond, msg) => { if (!cond) throw new Error(msg); };
export const FIPS = { AL: "01", AK: "02", AZ: "04", AR: "05", CA: "06", CO: "08", CT: "09", DE: "10", DC: "11", FL: "12", GA: "13", HI: "15", ID: "16", IL: "17", IN: "18", IA: "19", KS: "20", KY: "21", LA: "22", ME: "23", MD: "24", MA: "25", MI: "26", MN: "27", MS: "28", MO: "29", MT: "30", NE: "31", NV: "32", NH: "33", NJ: "34", NM: "35", NY: "36", NC: "37", ND: "38", OH: "39", OK: "40", OR: "41", PA: "42", RI: "44", SC: "45", SD: "46", TN: "47", TX: "48", UT: "49", VT: "50", VA: "51", WA: "53", WV: "54", WI: "55", WY: "56" };
