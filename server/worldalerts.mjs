// #world-alerts: earthquakes, US weather warnings, ships stopped at the sea passages and new US sanctions, posted to a Discord
// channel (the Eclipse-X community) through a webhook. Each alert names the Karasu port or plant near it and the tickers tied to it.
// Off until both settings are in .env:
//   WORLD_ALERTS_ON=1
//   WORLD_ALERTS_WEBHOOK_URL=https://discord.com/api/webhooks/...   the channel's webhook address. A secret: anyone who has it can post there.
//   WORLD_ALERTS_HOUR=8        the hour the daily digest goes out, New York time (8 if not set)
//   WORLD_ALERTS_INSTANT=0     turns off the single posts for big events between digests (on if not set)
//
// Two kinds of post, both embeds, neither able to ping anyone:
//   - the digest, once a day: the past 24 hours from the feeds Karasu already reads. A quiet day still gets a short post.
//   - an instant post, only for something big near a Karasu point: a strong earthquake, a hurricane or tsunami warning.
//     Each event is posted once, at most a few a day, and what was already in force when this first started is never posted.
// Facts with a source and a date only. No read, no call to buy or sell. A restart does not post twice: what went out is kept with the accounts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIPS } from "./feedkit.mjs";
import { PLACES } from "./places.mjs";

const OK_HOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
const HOUR = 3_600_000, DAY = 24 * HOUR;
const PINK = 15277667, RED = 15158332;
const nyHour = (ms) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(ms)));
const nyDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(ms));
const nyDate = (ms) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "long", month: "short", day: "numeric" }).format(new Date(ms));
const nyWhen = (ms) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(ms)).replace(":00", "") + " ET";
const one = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const cut = (s, n) => { s = String(s || ""); return s.length > n ? s.slice(0, n - 3).trimEnd() + "..." : s; };

/** Great-circle distance in km between two [lon, lat] points. */
export function km(a, b) {
  const r = Math.PI / 180, x = Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(Math.min(1, x)));
}

/* ---------- which US state a point is in, from the map's own state shapes (web/app/states.json, TopoJSON) */
const STATE_OF_FIPS = Object.fromEntries(Object.entries(FIPS).map(([ab, f]) => [f, ab]));
export function stateShapes(topo) {
  const t = topo.transform, arcs = topo.arcs.map((arc) => { let x = 0, y = 0; return arc.map(([dx, dy]) => { x += dx; y += dy; return t ? [x * t.scale[0] + t.translate[0], y * t.scale[1] + t.translate[1]] : [x, y]; }); });
  const ring = (ids) => { const out = []; for (const i of ids) { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; out.push(...(out.length ? a.slice(1) : a)); } return out; };
  const shapes = [];
  for (const g of topo.objects.states.geometries) {
    const ab = STATE_OF_FIPS[String(g.id).padStart(2, "0")]; if (!ab) continue;
    const polys = g.type === "Polygon" ? [g.arcs] : g.type === "MultiPolygon" ? g.arcs : [];
    shapes.push({ ab, name: (g.properties && g.properties.name) || ab, polys: polys.map((p) => p.map(ring)) });
  }
  return shapes;
}
const inRing = ([x, y], r) => { let inside = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside; } return inside; };
/** The state code a [lon, lat] point is in, or "" when it is not in one. */
export function stateAt(shapes, ll) {
  for (const s of shapes) for (const p of s.polys) if (p.length && inRing(ll, p[0]) && !p.slice(1).some((h) => inRing(ll, h))) return s.ab;
  return "";
}
let shapesCache = null;
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const loadShapes = () => { if (shapesCache) return shapesCache; try { shapesCache = stateShapes(JSON.parse(fs.readFileSync(path.join(root, "web", "app", "states.json"), "utf8"))); } catch { shapesCache = []; } return shapesCache; };
const STATE_NAME = () => Object.fromEntries(loadShapes().map((s) => [s.ab, s.name]));

/* ---------- the places an alert can be tied to: the map's data points and the counted ports and passages */
/** Every named place with a position. Tickers come only from live data points, since a planned point has no ties yet. */
export function placesFrom(points, shapes = []) {
  const out = [];
  for (const p of points || []) {
    if (!Array.isArray(p.ll)) continue;
    const syms = p.hot ? [...new Set((p.tied || []).map((t) => t[0]).filter((s) => s && t0(s)))] : [];
    out.push({ id: p.id, name: String(p.name || p.id).split(" · ")[0], ll: p.ll, syms, st: shapes.length ? stateAt(shapes, p.ll) : "" });
  }
  for (const p of PLACES) if (!out.some((o) => o.id === p.id)) out.push({ id: p.id, name: p.name, ll: p.ll, syms: [], st: "" });
  return out;
}
const t0 = (s) => /^\/?[A-Z][A-Z0-9.]{0,6}$/.test(s);
/** The nearest place within `max` km, and the tickers of every place with ties within that distance (nearest first, at most 8). */
export function nearest(places, ll, max = 300) {
  const by = places.map((p) => ({ p, d: km(p.ll, ll) })).filter((x) => x.d <= max).sort((a, b) => a.d - b.d);
  if (!by.length) return null;
  const syms = []; for (const { p } of by) for (const s of p.syms) if (!syms.includes(s) && syms.length < 8) syms.push(s);
  return { name: by[0].p.name, d: Math.round(by[0].d), syms };
}
const touches = (syms) => (syms.length ? `Touches: ${syms.join(", ")}` : "");

/* ---------- the digest */
const MAJOR_WX = /Hurricane|Typhoon|Tropical Storm|Storm Surge|Tsunami|Blizzard|Ice Storm|Extreme Cold|Hard Freeze|Extreme Heat|Excessive Heat/i;
const INSTANT_WX = /Hurricane Warning|Typhoon Warning|Storm Surge Warning|Tsunami Warning/i;

/**
 * Builds the day's digest from what the feeds hold. Pure: everything comes in as arguments, nothing is fetched or sent.
 *   detail   feeds.series().detail: { quakes, alerts, sanctions }
 *   passages traffic() rows for the sea passages, each with n, stopped and optional d1 (ships heard about a day before)
 *   prevStopped  { placeId: stopped } from the last digest, so the post can say what changed
 *   listed   sanctioned ships heard on the map right now: [{ name, program, ll }]
 *   seenAdds a Set of sanctions additions already posted; new ones are returned in `adds` for the caller to remember
 */
export function buildDigest({ detail = {}, passages = [], prevStopped = {}, listed = [], places = [], seenAdds = new Set(), now = Date.now(), home = "", shipsLive = true } = {}) {
  const base = String(home || "").replace(/\/+$/, ""), fields = [], since = now - DAY, names = STATE_NAME();

  // Earthquakes: magnitude 5.5 and up anywhere, or 4.5 and up near a Karasu place. Strongest first.
  const qs = ((detail.quakes && detail.quakes.list) || []).filter((q) => q.t >= since && q.t <= now + HOUR).map((q) => ({ ...q, near: nearest(places, q.ll, 300) }));
  const big = qs.filter((q) => q.mag >= 5.5 || (q.near && q.mag >= 4.5)).sort((a, b) => b.mag - a.mag || b.t - a.t);
  if (big.length) {
    const lines = big.slice(0, 5).map((q) => {
      const head = `▸ **M${q.mag.toFixed(1)}**, ${cut(q.place || "location not named", 70)}${q.depth != null ? `, ${Math.round(q.depth)} km deep` : ""}.${q.tsunami ? " Tsunami message issued." : ""}`;
      const near = q.near ? `\n  Near: ${q.near.name}${q.near.d >= 20 ? ` (${q.near.d} km)` : ""}${q.near.syms.length ? " · " + touches(q.near.syms) : ""}` : "\n  No Karasu port or plant within 300 km.";
      return head + near;
    });
    const more = qs.length - Math.min(5, big.length);
    fields.push({ name: "🌍 EARTHQUAKES · US Geological Survey", value: cut(lines.join("\n") + (more > 0 ? `\n${one(more, "more quake")} of magnitude 4.5 or more worldwide.` : ""), 1024) });
  } else if (qs.length) fields.push({ name: "🌍 EARTHQUAKES · US Geological Survey", value: `${one(qs.length, "quake")} of magnitude 4.5 or more, none strong or near a Karasu port or plant.` });

  // US weather warnings: the major kinds, states with Karasu places first.
  const by = (detail.alerts && detail.alerts.by) || {}, wx = [];
  for (const [st, list] of Object.entries(by)) for (const e of list || []) if (MAJOR_WX.test(e.event) || e.sev >= 3) wx.push({ st, ...e, here: places.filter((p) => p.st === st) });
  wx.sort((a, b) => (b.here.some((p) => p.syms.length) - a.here.some((p) => p.syms.length)) || b.sev - a.sev || b.zones - a.zones);
  if (wx.length) {
    const shown = wx.slice(0, 4).map((w) => {
      const tied = w.here.filter((p) => p.syms.length), syms = [...new Set(tied.flatMap((p) => p.syms))].slice(0, 8);
      const head = `▸ **${w.event}** in ${names[w.st] || w.st}, ${one(w.zones, "zone")}${w.ends ? `, until ${nyWhen(w.ends)}` : ""}.`;
      return head + (tied.length ? `\n  Near: ${tied.slice(0, 3).map((p) => p.name).join(", ")}${tied.length > 3 ? ` and ${tied.length - 3} more` : ""}\n  ${touches(syms)}` : "");
    });
    const rest = new Set(wx.slice(4).map((w) => w.st)).size;
    fields.push({ name: "🌀 US WEATHER WARNINGS · National Weather Service", value: cut(shown.join("\n") + (rest ? `\nMore warnings in force in ${one(rest, "other state")}.` : ""), 1024) });
  }

  // Sea passages: ships stopped right now, against the last digest. Only while the ship feed is live, so an outage never reads as a jam.
  const next = {};
  if (shipsLive && passages.length) {
    const rows = passages.filter((p) => p.n >= 5).map((p) => { next[p.id] = p.stopped; return { ...p, was: prevStopped[p.id], near: nearest(places, p.ll, 200) }; });
    rows.sort((a, b) => (b.stopped - (b.was ?? b.stopped)) - (a.stopped - (a.was ?? a.stopped)) || b.stopped / b.n - a.stopped / a.n);
    const lines = rows.filter((p) => p.stopped > 0).slice(0, 4).map((p) => {
      const change = p.was == null ? "" : p.stopped > p.was ? `, up from ${p.was} a day ago` : p.stopped < p.was ? `, down from ${p.was} a day ago` : ", same as a day ago";
      return `▸ **${p.name}:** ${p.stopped} of ${p.n} ships stopped${change}.${p.near && p.near.syms.length ? `\n  ${touches(p.near.syms)}` : ""}`;
    });
    if (lines.length) fields.push({ name: "⚓ SEA PASSAGES · Karasu ship feed", value: cut(lines.join("\n"), 1024) });
  }

  // US sanctions: names added since the last digest, and listed ships the map hears right now.
  const all = (detail.sanctions && detail.sanctions.added) || [], adds = all.filter((a) => !seenAdds.has(addKey(a)));
  const sl = [];
  if (adds.length) {
    const ships = adds.filter((a) => a.type === "vessel"), progs = {};
    for (const a of adds) for (const p of String(a.program || "").split(/\]\s*\[|;\s*/)) { const q = p.replace(/[[\]]/g, "").trim(); if (q) progs[q] = (progs[q] || 0) + 1; }
    const top = Object.entries(progs).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([p, c]) => `${p} (${c})`);
    sl.push(`▸ **${one(adds.length, "name")} added**${ships.length ? `, ${one(ships.length, "ship")} among them` : ""}.${top.length ? ` Most under ${top.join(", ")}.` : ""}`);
    if (ships.length) sl.push(`  Ships: ${ships.slice(0, 4).map((s) => cut(s.name, 40)).join(", ")}${ships.length > 4 ? ` and ${ships.length - 4} more` : ""}`);
  }
  if (listed.length) sl.push(`▸ **${one(listed.length, "ship")} on the list heard on the map now:** ${listed.slice(0, 3).map((s) => { const n = nearest(places, s.ll, 400); return cut(s.name, 40) + (n ? ` near ${n.name}` : ""); }).join("; ")}.`);
  if (sl.length) fields.push({ name: "🚫 US SANCTIONS · Treasury, OFAC", value: cut(sl.join("\n"), 1024) });

  const quiet = !fields.length;
  const embed = {
    title: "KARASU // WORLD ALERTS",
    ...(base ? { url: base + "/see?ref=world-alerts" } : {}),
    color: PINK,
    description: `**${nyDate(now)}** · the past 24 hours${quiet ? "\n\nA quiet day. No strong earthquake, major US weather warning, jam at a sea passage or new US sanction since the last post." : ""}`,
    fields,
    footer: { text: "Karasu · Facts with a source and a date. Not investment advice." },
    timestamp: new Date(now).toISOString(),
  };
  return { embed, adds, stopped: next, quiet };
}
const addKey = (a) => `${a.on}|${a.name}`;

/* ---------- instant posts: one event, posted once */
/** Events big enough to post on their own. Each has a key, so it is posted once. */
export function instantEvents({ detail = {}, places = [], now = Date.now() } = {}) {
  const out = [], names = STATE_NAME();
  for (const q of (detail.quakes && detail.quakes.list) || []) {
    if (q.t < now - 6 * HOUR) continue;
    const near = nearest(places, q.ll, 300);
    if (!((q.mag >= 6.5 && near && near.syms.length) || (q.mag >= 7.5) || (q.tsunami && q.mag >= 7))) continue;
    out.push({ key: "quake:" + q.id, embed: {
      title: `KARASU // ALERT · M${q.mag.toFixed(1)} EARTHQUAKE`, color: RED,
      description: `${cut(q.place || "Location not named", 90)}${q.depth != null ? `, ${Math.round(q.depth)} km deep` : ""}.${q.tsunami ? "\nA tsunami message has been issued for it." : ""}` +
        (near ? `\n\nNear: **${near.name}**${near.d >= 20 ? ` (${near.d} km)` : ""}${near.syms.length ? `\n${touches(near.syms)}` : ""}` : "\n\nNo Karasu port or plant within 300 km."),
      ...(q.url ? { url: q.url } : {}),
      footer: { text: "US Geological Survey. Early figures can be revised. Not investment advice." }, timestamp: new Date(q.t).toISOString() } });
  }
  for (const [st, list] of Object.entries((detail.alerts && detail.alerts.by) || {})) for (const e of list || []) {
    if (!INSTANT_WX.test(e.event)) continue;
    const here = places.filter((p) => p.st === st && p.syms.length); if (!here.length) continue;
    out.push({ key: `wx:${st}:${e.event}:${e.ends || ""}`, embed: {
      title: `KARASU // ALERT · ${e.event.toUpperCase()}`, color: RED,
      description: `In force in ${names[st] || st}, ${one(e.zones, "zone")}${e.ends ? `, until ${nyWhen(e.ends)}` : ""}.\n\nNear: **${here.slice(0, 3).map((p) => p.name).join(", ")}**\n${touches([...new Set(here.flatMap((p) => p.syms))].slice(0, 8))}`,
      footer: { text: "National Weather Service. Not investment advice." }, timestamp: new Date(now).toISOString() } });
  }
  return out;
}

/* ---------- the intro: posted once, the first time the poster runs */
/** The pinned-style post that tells the channel what it is for. */
export function introEmbed(home = "") {
  const site = (home || "https://karasu.blackcrownvxj.com").replace(/\/+$/, ""), map = site + "/see?ref=world-alerts";
  return {
    title: "KARASU // WORLD ALERTS", url: map, color: PINK,
    description: "> The world moves markets before the headlines do.\n\nThis channel posts the real-world events that touch a ticker, straight from Karasu's live feeds. Nobody writes these by hand.\n\n" +
      "**WHAT LANDS HERE**\n🌍 **Earthquakes** from the US Geological Survey\n🌀 **US weather warnings** from the National Weather Service: hurricanes, freezes, blizzards, heat\n⚓ **Sea passages** like Suez and Hormuz: how many ships are stopped, from Karasu's ship feed\n🚫 **US sanctions** from the Treasury: names added, and listed ships heard on the map\n\n" +
      "**EVERY ALERT SHOWS**\n▸ The Karasu port, terminal or plant near it\n▸ The tickers tied to that place\n▸ Where the fact came from\n\n" +
      "**WHEN**\n▸ One digest every morning at 8 AM ET, before the US open\n▸ A single post as it happens for anything big near a Karasu place\n\n" +
      "**STRAIGHT WITH YOU**\nThese are facts with a source and a date. No buy or sell calls, and nothing here is investment advice.",
    fields: [
      { name: "THE MAP", value: `[Open it, no account](${map})`, inline: true },
      { name: "START FREE", value: `[Create account](${site}/signup)`, inline: true },
      { name: "THE SITE", value: `[${site.replace(/^https?:\/\//, "")}](${site})`, inline: true },
    ],
    image: { url: site + "/img/og.jpg" },
    footer: { text: "Karasu · A BlackCrownVxJ LLC System" },
  };
}

/* ---------- the poster */
export function startWorldAlerts({ env = process.env, store, feeds, fleet = null, passages = () => [], shipsLive = () => false, points = () => [], home = "", log = console.log, auto = true, fetchFn = fetch, now = () => Date.now() }) {
  const url = String(env.WORLD_ALERTS_WEBHOOK_URL || "").trim(), wanted = env.WORLD_ALERTS_ON === "1", hookOk = OK_HOOK.test(url), on = wanted && hookOk;
  const hour = Math.min(23, Math.max(0, Number(env.WORLD_ALERTS_HOUR ?? 8) || 8)), instantOn = env.WORLD_ALERTS_INSTANT !== "0", perDay = 6;
  const st = (store.data.worldAlerts = store.data.worldAlerts || {});
  st.told = st.told || {}; st.adds = st.adds || [];
  let placeCache = null, placeFor = null;
  const places = () => { const p = points(); if (placeCache && placeFor === p) return placeCache; placeFor = p; return (placeCache = placesFrom(p, loadShapes())); };
  const detail = () => { try { return (feeds && feeds.series().detail) || {}; } catch { return {}; } };
  /** Sanctioned ships the map hears right now, matched by IMO number or MMSI. */
  const listed = () => {
    const k = feeds && feeds.kept ? feeds.kept("ofac") : null; if (!k || !fleet || !shipsLive()) return [];
    const out = []; for (const s of fleet.ships.values()) { if (s.lat === undefined) continue; const hit = (s.imo && k.imo && k.imo[s.imo]) || (k.mmsi && k.mmsi[s.id]); if (hit) out.push({ name: s.name || hit[0], program: hit[1], ll: [s.lon, s.lat] }); }
    return out;
  };
  const build = (t = now()) => buildDigest({ detail: detail(), passages: (passages() || []).filter((p) => p.kind === "passage"), prevStopped: st.stopped || {}, listed: listed(), places: places(), seenAdds: new Set(st.adds), now: t, home, shipsLive: shipsLive() });
  /** The digest that would go out now, without sending it, so the owner can see it first. */
  const preview = (t = now()) => { const d = build(t); return { day: nyDay(t), embed: d.embed, quiet: d.quiet }; };

  async function send(embed) {
    try {
      const r = await fetchFn(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "Karasu", embeds: [embed], allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(15_000) });
      if (!r.ok) throw new Error("Discord answered " + r.status);
      return { ok: true };
    } catch (e) { return { ok: false, reason: String((e && e.message) || e).split(url).join("[webhook]").slice(0, 160) }; }
  }
  async function post({ t = now(), force = false } = {}) {
    if (!on) return { ok: false, reason: wanted ? "WORLD_ALERTS_WEBHOOK_URL is not a Discord webhook address" : "off" };
    const day = nyDay(t); if (!force && st.lastDay === day) return { ok: false, reason: "already posted today" };
    const d = build(t);
    st.lastDay = day; store.save(); // marked first, so a crash after sending does not post twice
    const r = await send(d.embed);
    if (r.ok) { st.stopped = d.stopped; st.adds = [...st.adds, ...d.adds.map(addKey)].slice(-2000); st.last = { day, at: t, ok: true, quiet: d.quiet }; log(`[world-alerts] digest posted${d.quiet ? " (quiet day)" : ""}`); }
    else { st.last = { day, at: t, ok: false, reason: r.reason }; log("[world-alerts] digest not posted: " + r.reason); }
    store.save(); return r;
  }
  /** Posts each big event once. On the very first pass nothing is posted: what is already in force is only remembered. */
  async function instant(t = now()) {
    if (!on || !instantOn) return [];
    const evs = instantEvents({ detail: detail(), places: places(), now: t }), sent = [];
    for (const [k, at] of Object.entries(st.told)) if (t - at > 10 * DAY) delete st.told[k];
    if (!st.primed) { for (const e of evs) st.told[e.key] = t; st.primed = true; store.save(); return []; }
    const today = Object.values(st.told).filter((at) => t - at < DAY).length;
    for (const e of evs) {
      if (st.told[e.key] || today + sent.length >= perDay) continue;
      st.told[e.key] = t; store.save();
      const r = await send(e.embed); if (r.ok) { sent.push(e.key); log(`[world-alerts] posted ${e.key}`); } else log("[world-alerts] not posted: " + r.reason);
    }
    return sent;
  }
  /** Posts the intro once. A failed post is tried again on the next start. WORLD_ALERTS_INTRO=0 skips it. */
  async function intro() {
    if (!on || st.introDone || env.WORLD_ALERTS_INTRO === "0") return { ok: false, reason: st.introDone ? "already posted" : "off" };
    st.introDone = true; store.save(); // marked first, so a crash after sending does not post twice
    const r = await send(introEmbed(home));
    if (r.ok) log("[world-alerts] intro posted"); else { st.introDone = false; log("[world-alerts] intro not posted: " + r.reason); }
    store.save(); return r;
  }
  let timer = null;
  if (auto && on) {
    setTimeout(() => intro().catch(() => {}), 5_000).unref?.();
    const tick = () => { const t = now(); if (nyHour(t) >= hour && st.lastDay !== nyDay(t)) post({ t }).catch(() => {}); instant(t).catch(() => {}); };
    timer = setInterval(tick, 10 * 60_000); timer.unref?.();
    setTimeout(() => instant().catch(() => {}), 90_000).unref?.(); // the feeds need a minute after a start before there is anything to read
    log(`[world-alerts] on. The digest goes out at ${hour}:00 New York time${instantOn ? ", big events as they come" : ""}.`);
  } else if (wanted && !hookOk) log("[world-alerts] WORLD_ALERTS_ON is set but WORLD_ALERTS_WEBHOOK_URL is not a Discord webhook address, so nothing is posted.");
  return { on, preview, post, instant, intro, status: () => ({ on, wanted, hookOk, hour, instant: instantOn, intro: !!st.introDone, last: st.last || null }), stop: () => clearInterval(timer) };
}
