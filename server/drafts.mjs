// New map entries drafted from the live feeds, for the owner to approve on the admin page.
// Every half hour the feeds' figures are checked for a big move (5% or more by default, DRAFT_MIN_PCT changes it). Each one becomes
// a draft entry written from the figure itself: its label, the number and the change, exactly as the source gives them.
// Nothing reaches the map until the owner approves it, and the owner can reword it first. Approved entries join the feed on the
// map, the front page's "latest" and the weekly email. Kept in data/drafts.json so a restart loses nothing.
import fs from "node:fs";
import path from "node:path";
import { candidates, dayLabel } from "./growth.mjs";

const MAX_PENDING = 60, MAX_KEPT = 400;
/** The entry's words, from the figure alone: "S&P 500 futures at 6,890.25, up 5.2% on the day". No read and no forecast. */
export const draftText = (c) => `${c.label} at ${c.text}, ${c.change}`.replace(/\s+/g, " ").replace(/\s*[\u2013\u2014]\s*/g, ", ").trim().slice(0, 200);

export function startDrafts({ dataDir, feeds, env = process.env, log = console.log, auto = true, now = () => Date.now() }) {
  const file = path.join(dataDir, "drafts.json"), minPct = Math.max(1, Number(env.DRAFT_MIN_PCT) || 5);
  let d = { pending: [], approved: [], rejected: [] };
  try { if (fs.existsSync(file)) d = { ...d, ...JSON.parse(fs.readFileSync(file, "utf8")) }; } catch (e) { log("[drafts] could not read drafts.json: " + e.message); }
  const save = () => { try { fs.writeFileSync(file + ".tmp", JSON.stringify(d)); fs.renameSync(file + ".tmp", file); } catch (e) { log("[drafts] could not save: " + e.message); } };
  const known = () => new Set([...d.pending.map((x) => x.key), ...d.approved.map((x) => x.key), ...d.rejected]);

  /** Looks at the feeds once and adds any new big move as a draft. Returns how many were added. */
  function scan() {
    const seen = known(), t = now(); let added = 0;
    for (const c of candidates(feeds.public({ paid: true }), { minPct })) {
      if (seen.has(c.key)) continue;
      d.pending.unshift({ ...c, draft: draftText(c), at: t }); seen.add(c.key); added++;
    }
    if (d.pending.length > MAX_PENDING) d.pending.length = MAX_PENDING;
    if (added) save();
    return added;
  }
  function approve(key, text) {
    const i = d.pending.findIndex((x) => x.key === key); if (i < 0) return null;
    const c = d.pending.splice(i, 1)[0], words = String(text || c.draft).replace(/[\u0000-\u001f]/g, " ").replace(/\s*[\u2013\u2014]\s*/g, ", ").trim().slice(0, 200);
    const e = { key, when: dayLabel(now()), desk: c.desk, text: words, source: c.sourceName, at: now() };
    d.approved.unshift(e); if (d.approved.length > MAX_KEPT) d.approved.length = MAX_KEPT; save(); return e;
  }
  function reject(key) {
    const i = d.pending.findIndex((x) => x.key === key); if (i < 0) return false;
    d.pending.splice(i, 1); d.rejected.push(key); if (d.rejected.length > 2000) d.rejected = d.rejected.slice(-2000); save(); return true;
  }
  function remove(key) { const i = d.approved.findIndex((x) => x.key === key); if (i < 0) return false; d.approved.splice(i, 1); d.rejected.push(key); save(); return true; }
  /** Approved entries as feed rows: [when, desk, text, tone, label, pointId]. They carry no read, so tone is flat and the label empty. */
  const rows = () => d.approved.map((e) => [e.when, e.desk, e.text, "flat", "", null]);

  let timer = null;
  if (auto) { timer = setInterval(() => { try { scan(); } catch (e) { log("[drafts] " + e.message); } }, 30 * 60_000); timer.unref?.(); }
  return { scan, approve, reject, remove, rows, list: () => ({ minPct, pending: d.pending, approved: d.approved.slice(0, 50) }), stop: () => clearInterval(timer) };
}
