// One data point a day, posted to a Discord channel (the Eclipse-X community) through a webhook. Off until both settings are in .env:
//   DAILY_POST_ON=1
//   DAILY_WEBHOOK_URL=https://discord.com/api/webhooks/...   the channel's webhook address. A secret: anyone who has it can post there.
//   DAILY_POST_HOUR=9   the hour it goes out, New York time (9 if not set)
// The post carries the facts and a link to the open map. The read stays in the account. It posts at most once a day, and a restart
// does not post twice, because the last day it posted is kept with the accounts.
import { pickDaily, dailyPost, dayLabel } from "./growth.mjs";

const OK_HOOK = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
const nyHour = (ms) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", hourCycle: "h23" }).format(new Date(ms)));
const nyDay = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date(ms));

export function startDaily({ env = process.env, store, points, home = "", log = console.log, auto = true, fetchFn = fetch, now = () => Date.now() }) {
  const url = String(env.DAILY_WEBHOOK_URL || "").trim(), wanted = env.DAILY_POST_ON === "1", hookOk = OK_HOOK.test(url), on = wanted && hookOk;
  const hour = Math.min(23, Math.max(0, Number(env.DAILY_POST_HOUR ?? 9) || 9)), base = String(home || "").replace(/\/+$/, "");
  const st = (store.data.daily = store.data.daily || {});
  /** Builds today's post without sending it, so the owner can see what would go out. */
  const preview = (t = now()) => { const p = pickDaily(points(), t); return p ? { id: p.id, day: dayLabel(t), text: dailyPost(p, base) } : null; };
  async function post({ t = now(), force = false } = {}) {
    if (!on) return { ok: false, reason: wanted ? "DAILY_WEBHOOK_URL is not a Discord webhook address" : "off" };
    const day = nyDay(t); if (!force && st.lastDay === day) return { ok: false, reason: "already posted today" };
    const pv = preview(t); if (!pv) return { ok: false, reason: "no data point to post" };
    st.lastDay = day; store.save(); // marked first, so a crash after sending does not post twice
    try {
      const r = await fetchFn(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ content: pv.text, allowed_mentions: { parse: [] } }) });
      if (!r.ok) throw new Error("Discord answered " + r.status);
      st.last = { day, id: pv.id, at: t, ok: true }; store.save(); log(`[daily] posted ${pv.id}`); return { ok: true, id: pv.id };
    } catch (e) {
      const why = String((e && e.message) || e).split(url).join("[webhook]").slice(0, 160);
      st.last = { day, at: t, ok: false, reason: why }; store.save(); log("[daily] not posted: " + why); return { ok: false, reason: why };
    }
  }
  let timer = null;
  if (auto && on) {
    const tick = () => { const t = now(); if (nyHour(t) >= hour && st.lastDay !== nyDay(t)) post({ t }).catch(() => {}); };
    timer = setInterval(tick, 10 * 60_000); timer.unref?.();
    log(`[daily] on. One data point a day at ${hour}:00 New York time.`);
  } else if (wanted && !hookOk) log("[daily] DAILY_POST_ON is set but DAILY_WEBHOOK_URL is not a Discord webhook address, so nothing is posted.");
  return { on, preview, post, status: () => ({ on, wanted, hookOk, hour, last: st.last || null }), stop: () => clearInterval(timer) };
}
