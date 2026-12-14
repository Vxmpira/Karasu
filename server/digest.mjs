// The weekly email and the watchlist alerts. Both are off until their setting is on in .env, and both need mail to be set up.
//   DIGEST_ON=1        a weekly email on Monday morning, New York time, with the week's new data points. Each email has a one-click unsubscribe.
//   DIGEST_DEFAULT=0   new accounts start with the weekly email off instead of on. Anyone can change it on their account page.
//   WATCH_ALERTS_ON=1  paid accounts get an email when something on their watchlist moves: a new entry on a watched point or ticker,
//                      or a watched ship that stops, starts again or gives a new destination. At most one email an hour per account.
// What has been sent is kept in the account store, so a restart sends nothing twice.
import crypto from "node:crypto";
import { weekKey, whenValue, sign, signedOk, wantsDigest, digestText, watchHits, shipNews } from "./growth.mjs";

const HOUR = 3_600_000, DAY = 24 * HOUR;
const nyParts = (ms) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value])); return { day: p.weekday, hour: Number(p.hour) }; };
const rowKey = (f) => `${f[0]}|${f[2]}`;

export function startDigest({ env = process.env, store, mail, rows, points, fleet, stats = () => ({}), home = "", log = console.log, auto = true, now = () => Date.now() }) {
  const on = { digest: env.DIGEST_ON === "1", alerts: env.WATCH_ALERTS_ON === "1" };
  const byDefault = env.DIGEST_DEFAULT !== "0";
  const st = (store.data.digest = store.data.digest || {});
  // the key that signs unsubscribe links: DIGEST_SECRET if set, otherwise one made once and kept with the accounts
  if (!env.DIGEST_SECRET && !st.secret) { st.secret = crypto.randomBytes(24).toString("hex"); store.save(); }
  const secret = env.DIGEST_SECRET || st.secret;
  const base = String(home || "").replace(/\/+$/, "");
  const unsubLink = (u) => `${base}/api/digest/unsubscribe?u=${encodeURIComponent(u.id)}&t=${sign(secret, u.id)}`;
  const users = () => Object.values(store.data.users || {});

  /** The week's new entries: dated in the last 7 days, newest first. */
  const weekRows = (t) => rows().filter((f) => { const v = whenValue(f[0], t); return v && t - v <= 7 * DAY + DAY; }).sort((a, b) => whenValue(b[0], t) - whenValue(a[0], t));

  async function sendDigest({ force = false, t = now() } = {}) {
    const wk = weekKey(t);
    if (!force && st.lastWeek === wk) return { sent: 0, skipped: "already sent this week" };
    if (!mail.on) return { sent: 0, skipped: "mail is off" };
    st.lastWeek = wk; store.save(); // marked first, so a crash halfway sends no one a second copy
    const entries = weekRows(t), s = stats(); let sent = 0, failed = 0;
    for (const u of users()) {
      if (!wantsDigest(u, { byDefault })) continue;
      const m = digestText({ name: u.name, entries, paid: u.plan === "paid", home: base, unsubscribe: unsubLink(u), ships: s.ships, feeds: s.feeds, week: wk });
      const r = await mail.send({ to: u.email, subject: m.subject, text: m.text, headers: { "List-Unsubscribe": `<${unsubLink(u)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
      if (r.ok) sent++; else failed++;
    }
    st.last = { week: wk, at: t, sent, failed, entries: entries.length }; store.save();
    log(`[digest] week ${wk}: ${sent} sent, ${failed} failed, ${entries.length} entries`);
    return { sent, failed, entries: entries.length };
  }

  // ---- watchlist alerts, paid accounts only ----
  const al = (store.data.alerts = store.data.alerts || { seen: null, ships: {}, lastMail: {}, pending: {} });
  al.pending = al.pending || {};
  async function checkAlerts({ t = now() } = {}) {
    if (!mail.on) return { sent: 0, skipped: "mail is off" };
    const all = rows(), keys = all.map(rowKey);
    // the first run only learns what is already there, so turning alerts on does not mail out the whole history
    if (!al.seen) { al.seen = keys; store.save(); return { sent: 0, learned: keys.length }; }
    const seen = new Set(al.seen), fresh = all.filter((f) => !seen.has(rowKey(f)));
    let sent = 0;
    for (const u of users()) {
      if (u.plan !== "paid" || u.alerts === false || !u.watch) continue;
      const lines = watchHits(fresh, points(), u.watch).map((f) => `- ${f[0]}: ${f[2]}${f[5] ? `\n  ${base}/map/${encodeURIComponent(f[5])}` : ""}`);
      const mine = (al.ships[u.id] = al.ships[u.id] || {});
      for (const id of u.watch.ships || []) {
        const s = fleet && fleet.get ? fleet.get(id) : null; if (!s) continue;
        const nowSnap = { sog: s.sog || 0, dest: s.dest || "" }, news = shipNews(mine[id], nowSnap);
        if (news) lines.push(`- ${s.name || "Ship " + id} ${news.join(" and ")}.\n  ${base}/map?ship=${encodeURIComponent(id)}`);
        mine[id] = nowSnap;
      }
      for (const id of Object.keys(mine)) if (!(u.watch.ships || []).includes(id)) delete mine[id];
      const queued = (al.pending[u.id] || []).concat(lines).slice(-40);
      if (!queued.length) continue;
      if (t - (al.lastMail[u.id] || 0) < HOUR) { al.pending[u.id] = queued; continue; } // kept until the hour is up, then sent together
      lines.length = 0; lines.push(...queued);
      const r = await mail.send({ to: u.email, subject: `On your Karasu watchlist: ${lines.length} new`, text: `${u.name ? `Hi ${String(u.name).split(" ")[0]},` : "Hi,"}\n\nSomething on your watchlist moved.\n\n${lines.join("\n")}\n\nKarasu is a research tool and not investment advice.\nTo stop these alerts, turn them off on your account page: ${base}/account\n` });
      if (r.ok) { sent++; al.lastMail[u.id] = t; delete al.pending[u.id]; } else al.pending[u.id] = queued;
    }
    al.seen = keys; store.save();
    return { sent, fresh: fresh.length };
  }

  /** Sets the weekly email on or off for one account from a signed link. Returns the account, or null when the link is not good. */
  function unsubscribe(uid, token) {
    const u = store.data.users && store.data.users[uid];
    if (!u || !signedOk(secret, uid, token)) return null;
    u.digest = false; store.save(); return u;
  }

  let timer = null;
  if (auto && (on.digest || on.alerts)) {
    const tick = async () => {
      const t = now();
      try {
        if (on.digest) { const p = nyParts(t); if (p.day === "Mon" && p.hour >= 7 && st.lastWeek !== weekKey(t)) await sendDigest({ t }); }
        if (on.alerts) await checkAlerts({ t });
      } catch (e) { log("[digest] " + e.message); }
    };
    timer = setInterval(tick, 15 * 60_000); timer.unref?.(); setTimeout(tick, 60_000).unref?.();
    log(`[digest] ${[on.digest ? "weekly email on" : "", on.alerts ? "watchlist alerts on" : ""].filter(Boolean).join(", ")}${mail.on ? "" : ", but mail is off so nothing goes out"}.`);
  }
  return { on, byDefault, sendDigest, checkAlerts, unsubscribe, unsubLink, weekRows, status: () => ({ ...on, mail: mail.on, byDefault, last: st.last || null }), stop: () => clearInterval(timer) };
}
