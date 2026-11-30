// The reader: Crown, BlackCrown's own model, writes each desk's read from the figures the feeds hold, and Crown approves it.
//
// Code never edits a read. It only decides whether one may be shown:
//   1. every number in it must be in the figures it was given, exactly as published
//   2. it may not tell anyone what to do with their money
//   3. Crown has to approve it in a second pass, with the figures in front of it
// A draft that fails is asked for once more with the reason. If that fails too, nothing is published and the last
// approved read stays, with its own date. The owner can pull a read from the admin page at any time.
//
// Crown's room engine is private to Crown's own box, so Karasu asks through the one keyed door Crown's server
// keeps for it: POST /api/feed/read, which hands the question to one room and returns its answer. Settings, in .env only:
//   CROWN_URL     where Crown answers: https://blackcrown-intelligence.com
//   CROWN_KEY     the shared key. It must equal KARASU_READER_KEY in Crown's crown.env
//   READER_HOURS  optional: the shortest gap between two reads of one desk (default 6)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const DESKS = { energy: "Energy", goods: "Goods", livestock: "Livestock", contracts: "Contracts", macro: "Macro", metals: "Metals", crops: "Crops" };
const TONES = ["bull", "bear", "flat", "open"], WEIGHTS = ["High", "Medium", "Low"];
const HOUR = 3_600_000, MAX_AGE = 7 * 24 * HOUR;

const NUM = /\d[\d,]*(?:\.\d+)?/g;
const nums = (s) => (String(s).match(NUM) || []).map((t) => Number(t.replace(/,/g, ""))).filter(Number.isFinite);
const ADVICE = /\b(you should|we recommend|i recommend|i would (?:buy|sell)|recommend(?:s|ed)? (?:buying|selling|holding)|price target|target price|buy (?:now|the dip|signal|rating)|sell (?:now|signal|rating)|strong (?:buy|sell)|take profits?|stop[- ]loss|guaranteed?|risk[- ]free|sure thing)\b/i;
const NAMES = /\b(aladdin|blackrock|bloomberg)\b/i;
// Claims about history. The writer is handed this week's figures and nothing else, so it cannot know what is a record.
const HISTORY = /\b(record|all[- ]time|unprecedented|historic|historical|historically)\b/i;
const SINCE = /\b(?:highest|lowest|most|least|fewest|largest|smallest|biggest|strongest|weakest|first)\b[^.]{0,40}\bsince\b/i;
const DASH = /[\u2013\u2014]/;
const line = (f) => `${f.label}: ${f.text}${f.change ? ", " + f.change : ""} (${[f.period, f.source].filter(Boolean).join("; ")})${f.note ? " Note: " + f.note : ""}`;

/** Pulls the one JSON object out of a model's reply. Thinking blocks and code fences around it are dropped. */
export function parse(reply) {
  let s = String(reply ?? ""); const cut = s.lastIndexOf("</think>"); if (cut >= 0) s = s.slice(cut + 8);
  const a = s.indexOf("{"), b = s.lastIndexOf("}"); if (a < 0 || b <= a) return null;
  try { const j = JSON.parse(s.slice(a, b + 1)); return j && typeof j === "object" && !Array.isArray(j) ? j : null; } catch { return null; }
}

/** Why a draft has the wrong shape, or null when it is usable. */
export function shape(j) {
  const str = (v, lo, hi) => typeof v === "string" && v.trim().length >= lo && v.trim().length <= hi;
  if (!j) return "It did not answer with the one JSON object asked for.";
  if (!str(j.label, 3, 60)) return "The label is missing or longer than 60 characters.";
  if (!TONES.includes(j.tone)) return "The tone has to be one of bull, bear, flat or open.";
  if (!WEIGHTS.includes(j.weight)) return "The weight has to be High, Medium or Low.";
  if (!str(j.horizon, 3, 30)) return "The horizon is missing or too long.";
  if (!str(j.text, 80, 700)) return "The read has to be two to four sentences.";
  if (!Array.isArray(j.checks) || j.checks.length < 1 || j.checks.length > 5 || !j.checks.every((c) => str(c, 12, 260))) return "It needs one to five things to watch, one sentence each.";
  return null;
}

/** Why a draft may not be shown, or null when it passes. The figures are the only numbers it may use. */
export function check(j, figures) {
  const said = [j.label, j.horizon, j.text, ...j.checks].join("\n");
  const have = new Set(figures.flatMap((f) => nums([f.label, f.text, f.change, f.period, f.note].join(" "))));
  const extra = [...new Set(nums(said).filter((n) => !have.has(n)))];
  if (extra.length) return `It used numbers that are not in the figures: ${extra.slice(0, 6).join(", ")}. Every number has to appear in the figures exactly as written.`;
  const facts = figures.map((f) => [f.label, f.text, f.change, f.period, f.note].join(" ")).join(" ").toLowerCase();
  const hist = HISTORY.exec(said); if (hist && !facts.includes(hist[0].toLowerCase())) return `It calls something "${hist[0]}", and the figures do not say that. You know only these figures, so make no claim about history.`;
  const since = SINCE.exec(said); if (since && !facts.includes("since")) return `It makes a claim about history ("${since[0]}") that the figures do not make. You know only these figures.`;
  const adv = ADVICE.exec(said); if (adv) return `It reads as advice ("${adv[0]}"). A read says what the figures show. It never says what to do.`;
  if (NAMES.test(said)) return "It names another firm's product.";
  if (DASH.test(said)) return "It used a long dash. Use commas and full stops.";
  return null;
}

const tidy = (j) => ({ label: j.label.trim(), tone: j.tone, weight: j.weight, horizon: j.horizon.trim(), text: j.text.trim(), checks: j.checks.map((c) => c.trim()) });
const stamp = (ms) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  const d = Number(p.day), th = d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th";
  return `${p.month} ${d}${th}, ${p.hour}:${p.minute} ${p.dayPeriod} ET`;
};

const draftPrompt = (name, figures, why) => `You write the desk read for Karasu, a market research terminal. Write the read for the ${name} desk.

Rules:
- Use only the figures listed below. Every number you write must appear in them exactly as written. Do not round, add, subtract or estimate.
- These figures are all you know. Do not call anything a record, a high or a low for any period, or unusual, unless a figure says so in those words.
- This is research, not advice. Never tell anyone to buy, sell or hold anything, and give no price targets.
- Give a read, not a recap. Open with the one thing these figures add up to, in your own words. Do not list the figures one after another.
- Work the two or three figures that matter most into your sentences as the evidence, and close with the one development that would change the read. If the figures point in different directions, say which way each side points and use the tone "open".
- Write it the way a desk analyst would say it to a colleague: plain, direct sentences that follow from one another. No signposts or labels inside the text, such as "Key figures:" or "What would change this picture is". Just say it.
- The label is a verdict, not a topic, and it does not name the desk. "Stocks falling, runs high" is a verdict. "Energy update" is a topic.
- No long dashes.
- Reply with one JSON object and nothing else, in this shape:
{"label": "five words or fewer", "tone": "bull" or "bear" or "flat" or "open", "weight": "High" or "Medium" or "Low", "horizon": "Days" or "Weeks" or "Months" or "Quarters", "text": "two to four sentences", "checks": ["two to four things to watch next, one sentence each"]}
${why ? `\nYour last draft was turned down: ${why}\n` : ""}
Figures for the ${name} desk, as their sources published them:
${figures.map((f, i) => `${i + 1}. ${line(f)}`).join("\n")}`;

const reviewPrompt = (name, figures, j) => `You approve desk reads for Karasu, a market research terminal. A writer was given the figures below and wrote the read below for the ${name} desk.

Approve it only if all of this is true:
- every claim in it follows from the figures
- no number appears in it that is not in the figures
- it gives no advice to buy, sell or hold and no price target
- its tone matches what its text says (bull, bear, flat, or open when the figures disagree)
- it says what the figures add up to and what would change that. A draft that only restates the figures one after another is not approved

Reply with one JSON object and nothing else: {"approve": true or false, "reason": "one sentence"}

Figures:
${figures.map((f, i) => `${i + 1}. ${line(f)}`).join("\n")}

Read:
${JSON.stringify(j)}`;

/**
 * Starts the reader.
 *   run(desk)      writes one desk now; resolves to that desk's status row, or null for an unknown desk
 *   pull(desk)     takes a published read down and stops writing that desk until run(desk) is called
 *   status()       what the admin page shows. Never a key or an address
 *   public({paid}) what the terminal is sent: the reads for a paid account, only the desk names for a free one
 */
export function startReader({ env = process.env, dataDir, log = console.log, fetchFn = fetch, feeds, now = Date.now, auto = true, every = 30 * 60_000, first = 90_000 } = {}) {
  const url = String(env.CROWN_URL || "").trim().replace(/\/+$/, ""), key = String(env.CROWN_KEY || "").trim();
  const missing = [["CROWN_URL", /^https?:\/\/[^\s/]+/.test(url)], ["CROWN_KEY", key.length >= 24]].filter((x) => !x[1]).map((x) => x[0]);
  // Crown answers within 110 seconds or says it could not, so waiting a little longer than that always gets Crown's own reason.
  const on = !missing.length, gap = Math.max(1, Number(env.READER_HOURS) || 6) * HOUR, timeout = Math.max(20, Number(env.READER_TIMEOUT_S) || 125) * 1000;
  const file = dataDir ? path.join(dataDir, "reader.json") : null;
  let state = {}, busy = null, room = "";
  try { if (file && fs.existsSync(file)) state = JSON.parse(fs.readFileSync(file, "utf8")).desks || {}; } catch { state = {}; }
  const save = () => { if (!file) return; try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify({ desks: state })); fs.renameSync(file + ".tmp", file); } catch (e) { log(`[reader] could not save: ${e.message}`); } };

  // The figures one desk has right now. The basis is a fingerprint of everything except prices, so a tick in a futures price is not a reason to write again.
  function figures(desk) {
    const list = [], steady = [];
    for (const s of feeds ? feeds.public({ paid: true }) : []) for (const r of s.readings) {
      if (r.desk !== desk || !r.text) continue;
      const f = { label: r.label, text: r.text, ...(r.change ? { change: r.change } : {}), period: r.period || "", source: s.name, ...(r.note ? { note: r.note } : {}) };
      list.push(f); if (!s.tier) steady.push(`${f.label}|${f.text}|${f.period}`);
    }
    return { list: list.slice(0, 30), basis: crypto.createHash("sha256").update(steady.join("\n")).digest("hex").slice(0, 16) };
  }

  async function ask(message, tag) {
    let res;
    try {
      res = await fetchFn(`${url}/api/feed/read`, { method: "POST", headers: { "X-Karasu-Key": key, "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ message, tag }), signal: AbortSignal.timeout(timeout) });
    } catch (e) { throw new Error(e.name === "TimeoutError" ? `Crown did not answer within ${timeout / 1000} seconds.` : "Crown could not be reached. Check CROWN_URL and that Crown is running."); }
    if (res.status === 403) throw new Error("Crown turned the key down. CROWN_KEY here must equal KARASU_READER_KEY in Crown's crown.env.");
    if (res.status === 404) throw new Error("Crown has no door for the reader yet. Its server needs the update that adds /api/feed/read.");
    if (res.status === 503) throw new Error("Crown's room engine is not set up on its box.");
    if (res.status === 429) throw new Error("Crown is turning requests away for now. It allows 120 questions an hour.");
    let j = null; try { j = await res.json(); } catch { /* not JSON */ }
    if (!res.ok) throw new Error(`Crown could not write${j && j.message ? ": " + String(j.message).slice(0, 160) : ` (${res.status}).`}`);
    if (!j || typeof j.text !== "string") throw new Error("Crown's answer was not readable.");
    if (j.room) room = String(j.room).slice(0, 40);
    return j.text;
  }

  function note(desk, ok, reason, at) {
    const st = (state[desk] ||= {});
    st.last = { at, ok, reason }; st.log = [st.last, ...(st.log || [])].slice(0, 8); save();
    log(`[reader] ${desk}: ${ok ? "published" : "not published. " + reason}`);
    return row(desk);
  }

  async function write(desk) {
    const name = DESKS[desk], st = (state[desk] ||= {}), fig = figures(desk), at = now();
    if (fig.list.length < 2) return note(desk, false, "This desk has fewer than two live figures, so there is nothing to write from yet.", at);
    let why = "", read = null;
    try {
      for (let n = 0; n < 2 && !read; n++) {
        const j = parse(await ask(draftPrompt(name, fig.list, why), `${desk}-draft`));
        why = shape(j) || check(j, fig.list); if (why) continue;
        const verdict = parse(await ask(reviewPrompt(name, fig.list, j), `${desk}-review`));
        if (!verdict || typeof verdict.approve !== "boolean") { why = "Crown's approval did not come back as a yes or a no."; continue; }
        if (!verdict.approve) { why = "Crown did not approve it: " + String(verdict.reason || "no reason given").slice(0, 200); continue; }
        read = tidy(j);
      }
    } catch (e) { return note(desk, false, e.message, at); }
    if (!read) return note(desk, false, why, at);
    st.read = { ...read, at, when: stamp(at), basis: fig.basis, figures: fig.list };
    return note(desk, true, "Published.", at);
  }

  // One desk at a time, so a slow model is never asked two things at once.
  let chain = Promise.resolve();
  function run(desk) {
    if (!DESKS[desk]) return Promise.resolve(null);
    if (!on) return Promise.resolve(row(desk));
    delete (state[desk] ||= {}).paused;
    const job = chain.then(async () => { busy = desk; try { return await write(desk); } finally { busy = null; } });
    chain = job.catch(() => {}); return job;
  }
  function pull(desk) {
    if (!DESKS[desk]) return null;
    const st = (state[desk] ||= {}), at = now(); delete st.read; st.paused = true;
    return note(desk, false, "Pulled by the owner. It stays down until Write now is pressed.", at);
  }
  function due(desk) {
    const st = state[desk] || {}, t = now(); if (st.paused) return false;
    if (st.last && t - st.last.at < (st.last.ok ? gap : HOUR)) return false;
    const fig = figures(desk); if (fig.list.length < 2) return false;
    return !st.read || st.read.basis !== fig.basis || t - st.read.at > 24 * HOUR;
  }
  async function tick() { for (const desk of Object.keys(DESKS)) if (due(desk)) await run(desk); }

  const shown = (desk) => { const r = (state[desk] || {}).read; return r && now() - r.at < MAX_AGE ? r : null; };
  function row(desk) {
    const st = state[desk] || {}, r = shown(desk);
    return { id: desk, name: DESKS[desk], figures: figures(desk).list.length, read: r ? { label: r.label, tone: r.tone, text: r.text, when: r.when, at: r.at } : null, last: st.last || null, paused: Boolean(st.paused), busy: busy === desk };
  }
  const status = () => ({ on, missing, room, hours: gap / HOUR, busy, desks: Object.keys(DESKS).map(row) });
  function pub({ paid = false } = {}) {
    const have = Object.keys(DESKS).filter(shown);
    if (!paid) return { desks: {}, have };
    return { have, desks: Object.fromEntries(have.map((k) => { const r = shown(k); return [k, { label: r.label, tone: r.tone, weight: r.weight, horizon: r.horizon, text: r.text, checks: r.checks, when: r.when, at: r.at, figures: r.figures }]; })) };
  }

  let timer = null, start = null;
  if (on && auto) {
    const go = () => tick().catch((e) => log(`[reader] ${e.message}`));
    start = setTimeout(go, first); timer = setInterval(go, every); start.unref?.(); timer.unref?.();
    log(`[reader] on. Crown writes and approves, at most every ${gap / HOUR} hours a desk.`);
  } else if (auto) log(`[reader] off. Missing in .env: ${missing.join(", ")}.`);
  return { run, pull, status, public: pub, tick, stop() { clearTimeout(start); clearInterval(timer); } };
}
