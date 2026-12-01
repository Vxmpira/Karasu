// Tells the owner when something breaks, and when it comes back, by posting to a Discord channel through a webhook.
//
// Rules, so the channel stays quiet enough to be read:
//   - a message goes out when a thing has been broken for its hold time, once, and again each day it stays broken
//   - a "back" message goes out only for a thing that was reported broken
//   - nothing is posted while everything works, and there is no daily summary
//   - no account email, name or key ever goes into a message
//
// ALERT_WEBHOOK_URL in .env is the channel's webhook address. It is a secret: anyone who has it can post to the channel.
const MIN = 60_000, HOUR = 60 * MIN;
const OK_HOSTS = /^https:\/\/(?:canary\.|ptb\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

/** Addresses and long tokens are cut out of anything that came from an error message. */
export const scrub = (s) => String(s ?? "").replace(/[^\s<>()"']+@[^\s<>()"']+\.[a-z]{2,}/gi, "[address]").replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[key]").replace(/\s+/g, " ").trim().slice(0, 220);
const span = (ms) => { const m = Math.round(ms / MIN); return m < 90 ? `${Math.max(1, m)} minutes` : m < 48 * 60 ? `${Math.round(m / 60)} hours` : `${Math.round(m / 1440)} days`; };

export function startAlerts({ env = process.env, log = () => {}, fetchFn = globalThis.fetch, now = Date.now, auto = true, every = MIN, repeat = 24 * HOUR, watch = () => [], site = "" } = {}) {
  const url = String(env.ALERT_WEBHOOK_URL || "").trim(), on = OK_HOSTS.test(url);
  const missing = url && !on ? "ALERT_WEBHOOK_URL is not a Discord webhook address" : !url ? "ALERT_WEBHOOK_URL" : "";
  const seen = new Map(); // key -> { since, told, why }
  let last = null, timer = null, sent = 0;
  const name = site ? site.replace(/^https?:\/\//, "") : "Karasu";

  async function post(text) {
    if (!on) return { ok: false, reason: "off" };
    try {
      const res = await fetchFn(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: "Karasu", content: text.slice(0, 1900), allowed_mentions: { parse: [] } }), signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`Discord answered ${res.status}`);
      sent++; last = { at: now(), ok: true, text: text.slice(0, 160) }; return { ok: true };
    } catch (e) {
      // the webhook address must never reach the log, and an error from fetch can carry it
      const why = String((e && e.message) || e).split(url).join("[webhook]").slice(0, 160);
      last = { at: now(), ok: false, reason: why }; log(`[alerts] not sent: ${why}`); return { ok: false, reason: why };
    }
  }

  /** One pass over everything being watched. Each item: { key, bad, what, why, hold, then }. */
  async function check() {
    const t = now(); let items; try { items = watch() || []; } catch (e) { log(`[alerts] could not read the state: ${e.message}`); return []; }
    const out = [], live = new Set();
    for (const it of items) {
      live.add(it.key); const s = seen.get(it.key);
      if (it.bad) {
        const cur = s || { since: it.since || t, told: 0 }; cur.why = it.why || cur.why || "";
        seen.set(it.key, cur);
        if (!cur.told ? t - cur.since >= (it.hold ?? 0) : t - cur.told >= repeat) {
          const first = !cur.told; cur.told = t;
          out.push(`**${it.what} ${first ? "is down" : "is still down"}** (${name})${cur.why ? `\n${scrub(cur.why)}` : ""}${first ? "" : `\nDown for ${span(t - cur.since)}.`}${it.then ? `\n${it.then}` : ""}`);
        }
      } else if (s) {
        seen.delete(it.key);
        if (s.told) out.push(`**${it.what} is back** (${name})\nIt was down for ${span(t - s.since)}.`);
      }
    }
    for (const k of [...seen.keys()]) if (!live.has(k)) seen.delete(k); // a thing that is no longer watched is forgotten
    for (const text of out) await post(text);
    return out;
  }

  const status = () => ({ on, missing, sent, last, open: [...seen.entries()].filter(([, s]) => s.told).map(([k]) => k) });
  if (auto && on) { timer = setInterval(() => { check().catch(() => {}); }, every); timer.unref(); }
  if (on) log("[alerts] on. Failures and recoveries go to the Discord channel.");
  return { on, missing, post, check, status, stop: () => clearInterval(timer) };
}
