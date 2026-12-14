// Growth helpers: the small rules behind the public numbers, the free weekly reads, the weekly email, the founding price
// and the daily post. Plain functions with no library behind them, so each one is tested on its own.
import crypto from "node:crypto";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = 86_400_000;
export const ord = (d) => d + (d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th");
/** "Dec 14th", in New York time, the way every date on Karasu reads. */
export function dayLabel(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.month} ${ord(Number(p.day))}`;
}

/**
 * When a map entry happened, as a sortable number. Entries carry dates the way people write them: "Nov 20th", "Sep 2026", "Late 2025".
 * A day with no year is taken as the most recent such day on or before `now`. Unreadable dates sort last.
 */
export function whenValue(s, now = Date.now()) {
  const t = String(s || "").trim(), y0 = new Date(now).getUTCFullYear();
  let m = /^([A-Z][a-z]{2})\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/.exec(t);
  if (m && MON.includes(m[1])) {
    const mo = MON.indexOf(m[1]), d = Number(m[2]);
    if (m[3]) return Date.UTC(Number(m[3]), mo, d);
    const v = Date.UTC(y0, mo, d); return v > now + DAY ? Date.UTC(y0 - 1, mo, d) : v;
  }
  m = /^([A-Z][a-z]{2})\s+(\d{4})$/.exec(t); if (m && MON.includes(m[1])) return Date.UTC(Number(m[2]), MON.indexOf(m[1]), 15);
  m = /^(Early|Mid|Late)\s+(\d{4})$/i.exec(t); if (m) return Date.UTC(Number(m[2]), { early: 2, mid: 6, late: 10 }[m[1].toLowerCase()], 15);
  m = /^(\d{4})$/.exec(t); if (m) return Date.UTC(Number(m[1]), 6, 1);
  return -Infinity;
}
/** The newest entry of a feed list ([when, desk, text, tone, label, pointId] rows), whatever order the list is in. */
export function newest(feed, now = Date.now()) {
  let best = null, bv = -Infinity;
  for (const f of feed || []) { const v = whenValue(f[0], now); if (v > bv) { bv = v; best = f; } }
  return best;
}

/** The numbers the front page shows, built from what the server holds. Nothing about accounts, ever. */
export function publicStats({ info, ships, liveFeeds, companies, drafts = [] }) {
  const latest = newest([...(info.feedRows || []), ...drafts]) || null;
  return {
    points: info.points, companies, sources: info.sources,
    feeds: liveFeeds.length,
    ships: ships && ships.view !== "off" ? { tracked: ships.tracked, live: ships.view === "live" } : null,
    latest: latest ? { when: latest[0], desk: latest[1], text: latest[2], ...(latest[5] ? { id: latest[5] } : {}) } : null
  };
}

// ---------- three full reads a week for a free account ----------
/** The ISO week a moment falls in, as "2026-W51", counted in New York time so the week turns over at midnight there. */
export function weekKey(ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const d = new Date(Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day))), wd = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - wd);
  const y = d.getUTCFullYear(), w = Math.ceil(((d - Date.UTC(y, 0, 1)) / DAY + 1) / 7);
  return `${y}-W${String(w).padStart(2, "0")}`;
}
/** What this account has unlocked this week. Last week's list is dropped the first time it is read in a new week. */
export function unlocks(user, now = Date.now()) {
  const wk = weekKey(now), u = user.unlocks && user.unlocks.week === wk ? user.unlocks : { week: wk, ids: [] };
  return u;
}
/**
 * Asks to open one data point's full read. A paid account always may. A free one may open `limit` different points a week,
 * and may open one it already opened this week again for nothing. Returns { ok, left, ids, changed } or { ok:false, left:0 }.
 */
export function unlock(user, id, { now = Date.now(), limit = 3, paid = false } = {}) {
  if (paid) return { ok: true, left: null, ids: [], changed: false };
  const u = unlocks(user, now);
  if (u.ids.includes(id)) return { ok: true, left: Math.max(0, limit - u.ids.length), ids: u.ids, changed: false };
  if (u.ids.length >= limit) return { ok: false, left: 0, ids: u.ids, changed: false };
  user.unlocks = { week: u.week, ids: [...u.ids, id] };
  return { ok: true, left: limit - user.unlocks.ids.length, ids: user.unlocks.ids, changed: true };
}

// ---------- the weekly email and the unsubscribe link ----------
/** A link token that names one account and cannot be made up without the server's secret. */
export const sign = (secret, uid, purpose = "digest") => crypto.createHmac("sha256", String(secret)).update(`${purpose}:${uid}`).digest("hex").slice(0, 32);
export function signedOk(secret, uid, token, purpose = "digest") {
  if (!secret || !/^[0-9a-f]{32}$/.test(String(token || ""))) return false;
  const a = Buffer.from(sign(secret, uid, purpose)), b = Buffer.from(String(token));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
/** Whether this account gets the weekly email: on unless they turned it off, and only once the address is confirmed when mail checks addresses. */
export const wantsDigest = (u, { needVerified = true, byDefault = true } = {}) => (u.digest === undefined ? byDefault : Boolean(u.digest)) && (!needVerified || Boolean(u.verified));

/** The weekly email, in plain text. `entries` are feed rows from the last seven days, newest first. */
export function digestText({ name, entries, paid, home, unsubscribe, ships, feeds, week }) {
  const hi = name ? `Hi ${String(name).split(" ")[0]},` : "Hi,";
  const lines = entries.slice(0, 8).map((f) => `- ${f[0]}, ${cap(f[1])}: ${f[2]}${f[5] ? `\n  ${home}/map/${encodeURIComponent(f[5])}` : ""}`);
  const body = lines.length ? `Here is what the crow saw this week.\n\n${lines.join("\n")}` : "No new data points went on the map this week. The live figures kept updating, and the desks show where each stands.";
  const live = [ships ? `${ships.toLocaleString("en-US")} ships tracked` : "", feeds ? `${feeds} feeds live` : ""].filter(Boolean).join(" and ");
  const tail = paid ? "Each entry opens with its read, how to check it and the tickers it touches." : "On the free plan you can open 3 full reads a week. The paid plan opens every one.";
  return {
    subject: lines.length ? `What the crow saw: ${entries[0][2].slice(0, 70)}` : `What the crow saw, week ${week}`,
    text: `${hi}\n\n${body}\n\n${live ? `Right now Karasu has ${live}. ` : ""}${tail}\n\nOpen the terminal: ${home}/map\n\nKarasu is a research tool and not investment advice.\nTo stop these weekly emails: ${unsubscribe}\n`
  };
}
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

/** The feed rows a watchlist cares about: rows about a watched point, or about a point tied to a watched ticker. */
export function watchHits(rows, points, watch) {
  const pts = new Set(watch.points || []), tks = new Set(watch.tickers || []), byId = Object.fromEntries((points || []).map((p) => [p.id, p]));
  return rows.filter((f) => f[5] && (pts.has(f[5]) || ((byId[f[5]] || {}).tied || []).some((t) => tks.has(t[0]))));
}
/** A watched ship worth a word: it stopped, it started moving, or it changed where it says it is going. */
export function shipNews(before, now) {
  if (!before || !now) return null;
  const moving = (s) => (s.sog || 0) >= 1, out = [];
  if (moving(before) && !moving(now)) out.push("stopped");
  if (!moving(before) && moving(now)) out.push("is moving again");
  const d0 = String(before.dest || "").trim().toUpperCase(), d1 = String(now.dest || "").trim().toUpperCase();
  if (d1 && d0 !== d1) out.push(`now gives its destination as ${d1}`);
  return out.length ? out : null;
}

// ---------- onboarding ----------
export const DESK_CHOICES = { energy: "Energy", goods: "Goods and shipping", livestock: "Livestock", contracts: "Defense and contracts", macro: "Index futures and macro" };
const SEED = { macro: ["/ES", "/NQ", "/ZN"] };
/** The tickers a new account's watchlist starts with for the desk it picked: the first names on that desk's lists. */
export function seedWatch(desk, desks, tickers = {}) {
  if (SEED[desk]) return SEED[desk].filter((s) => !Object.keys(tickers).length || tickers[s]).slice(0, 5);
  const d = desks && desks[desk]; if (!d) return [];
  return [...new Set((d.tied || []).flatMap((g) => g[1].slice(0, 2)))].slice(0, 5);
}

// ---------- founding price and the daily post ----------
/** How many founding places are left: the limit less every account that ever paid at the founding price. */
export const foundingLeft = (users, limit) => Math.max(0, limit - users.filter((u) => u.billing && u.billing.founding).length);
/** The data point for a given day: walks the shown points in a fixed order, so every point gets its turn before any repeats. */
export function pickDaily(points, ms) {
  const shown = points.filter((p) => p.hot && p.what).sort((a, b) => a.id.localeCompare(b.id)); if (!shown.length) return null;
  return shown[Math.floor(ms / DAY) % shown.length];
}
/** The daily post: the fact and its source, the read left locked, and a link to sign up. Discord's limit is 2,000 characters. */
export function dailyPost(p, home) {
  const text = `**${p.name}** · ${p.when}\n${p.what}\nSource: ${p.src}\n\nWhat it likely means, how to check it and the tickers it touches are in the full read.\n${home}/see?p=${encodeURIComponent(p.id)}&ref=discord\n\n*Research, not investment advice.*`;
  return text.slice(0, 1990);
}

// ---------- candidates for new map entries, from the live figures ----------
/** The size of a move in a reading's change, in percent, or null. "up 4.1% on the year" gives 4.1, "down 0.04 points" gives null. */
export function movePct(change) { const m = /\b(up|down|rose|fell)\s+([\d.]+)%/i.exec(String(change || "")); return m ? (/down|fell/i.test(m[1]) ? -1 : 1) * Number(m[2]) : null; }
/** Readings that moved enough to be worth an entry on the map. Futures prices are left out: they move every day. */
export function candidates(sources, { minPct = 5 } = {}) {
  const out = [];
  for (const s of sources || []) {
    if (s.tier) continue;
    for (const r of s.readings || []) {
      const pct = movePct(r.change); if (pct === null || Math.abs(pct) < minPct || !r.text || !r.desk) continue;
      const key = crypto.createHash("sha256").update(`${s.id}|${r.label}|${r.text}|${r.period || ""}`).digest("hex").slice(0, 12);
      out.push({ key, source: s.id, sourceName: s.name, desk: r.desk, label: r.label, text: r.text, change: r.change, period: r.period || "", sym: r.sym || null, pct });
    }
  }
  return out.sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct));
}
