// Dated copies of the two files that cannot be rebuilt: the accounts (with each one's billing link) and the contact messages.
// Everything else under data/ is fetched again from its source, so it is not copied.
//
// One copy a day, kept for BACKUP_KEEP_DAYS (30 unless set). A copy is checked before it counts: the accounts file must
// parse and hold its users, or the run is marked failed and nothing older is thrown away.
//
// The same daily pass deletes contact messages older than MESSAGE_KEEP_DAYS (365 unless set), because the privacy policy
// says they are kept for 12 months. A line it cannot read is left alone.
//
// These copies sit on the same disk as the originals. They protect against a bad write, a bad deploy or a mistake.
// They do not protect against losing the machine: that needs a copy off the box, such as EBS snapshots.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const DAY = 86_400_000;
const stamp = (t) => new Date(t).toISOString().slice(0, 10);

export function startBackups({ env = process.env, dataDir, storeFile, store = null, log = () => {}, now = Date.now, auto = true, every = 60 * 60_000 } = {}) {
  const dir = path.join(dataDir, "backups");
  const set = Number(env.BACKUP_KEEP_DAYS), keepDays = env.BACKUP_KEEP_DAYS && Number.isFinite(set) && set >= 1 ? Math.floor(set) : 30;
  const sources = [storeFile ? { name: "store", file: storeFile, ext: "json", check: (text) => { const d = JSON.parse(text); if (!d || typeof d.users !== "object") throw new Error("the accounts file has no accounts in it"); return Object.keys(d.users).length; } } : null,
    { name: "contact", file: path.join(dataDir, "contact.jsonl"), ext: "jsonl", check: (text) => text.split("\n").filter(Boolean).length }].filter(Boolean);
  const setM = Number(env.MESSAGE_KEEP_DAYS), messageDays = env.MESSAGE_KEEP_DAYS && Number.isFinite(setM) && setM >= 1 ? Math.floor(setM) : 365;
  let last = null, error = null, timer = null;

  /** Deletes contact messages older than the privacy policy says they are kept. Returns how many went. */
  function tidy() {
    const file = path.join(dataDir, "contact.jsonl"); if (!fs.existsSync(file)) return 0;
    const cut = now() - messageDays * DAY, keep = [], gone = [];
    for (const line of fs.readFileSync(file, "utf8").split("\n").filter(Boolean)) {
      let m = null, t = NaN; try { m = JSON.parse(line); t = Date.parse(m.at); } catch { /* not ours to judge: kept */ }
      if (m && Number.isFinite(t) && t < cut) gone.push(m); else keep.push(line);
    }
    if (!gone.length) return 0;
    fs.writeFileSync(file + ".tmp", keep.length ? keep.join("\n") + "\n" : "", { mode: 0o600 }); fs.renameSync(file + ".tmp", file);
    if (store && store.data && store.data.handled) { // the "handled" marks of messages that no longer exist go with them
      for (const m of gone) delete store.data.handled[crypto.createHash("sha256").update(m.at + "|" + m.email).digest("hex").slice(0, 16)];
      if (store.save) store.save();
    }
    log(`[backup] deleted ${gone.length} contact message${gone.length === 1 ? "" : "s"} older than ${messageDays} days`);
    return gone.length;
  }

  const list = () => { try { return fs.readdirSync(dir).filter((f) => /^(store|contact)-\d{4}-\d{2}-\d{2}\.jsonl?$/.test(f)).sort(); } catch { return []; } };
  const have = (day) => list().some((f) => f.startsWith(`store-${day}.`) || (!storeFile && f.startsWith(`contact-${day}.`)));

  /** Makes today's copy. `force` replaces a copy already made today. Returns what was written. */
  function run({ force = false } = {}) {
    const t = now(), day = stamp(t);
    try {
      tidy(); // old messages go before the copy is made, so they are not carried into a new one
      if (store && store.flush) store.flush(); // what is in memory goes to disk first, so the copy is current
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      const made = [];
      for (const s of sources) {
        if (!fs.existsSync(s.file)) continue;
        const out = path.join(dir, `${s.name}-${day}.${s.ext}`);
        if (fs.existsSync(out) && !force) continue;
        const text = fs.readFileSync(s.file, "utf8"), rows = s.check(text);
        fs.writeFileSync(out + ".tmp", text, { mode: 0o600 }); fs.renameSync(out + ".tmp", out);
        made.push({ name: s.name, file: path.basename(out), bytes: Buffer.byteLength(text), rows });
      }
      // Only a good run earns the right to throw old copies away.
      const cut = stamp(t - keepDays * DAY); let dropped = 0;
      for (const f of list()) { const d = /(\d{4}-\d{2}-\d{2})/.exec(f)[1]; if (d < cut) { fs.unlinkSync(path.join(dir, f)); dropped++; } }
      error = null;
      if (made.length) { last = { at: t, files: made }; log(`[backup] ${made.map((m) => `${m.file} (${m.rows} ${m.name === "store" ? "account" : "message"}${m.rows === 1 ? "" : "s"})`).join(", ")}${dropped ? `. Removed ${dropped} older than ${keepDays} days` : ""}`); }
      return { ok: true, made, dropped };
    } catch (e) {
      error = { at: t, text: String((e && e.message) || e).slice(0, 200) }; log(`[backup] failed: ${error.text}`);
      return { ok: false, error: error.text };
    }
  }

  /** What the admin page shows. */
  function status() {
    const files = list(), days = [...new Set(files.map((f) => /(\d{4}-\d{2}-\d{2})/.exec(f)[1]))];
    return { on: true, keepDays, messageDays, days: days.length, newest: days[days.length - 1] || null, oldest: days[0] || null, last, error, where: "data/backups on this server" };
  }

  const tick = () => { if (!have(stamp(now()))) run(); };
  if (auto) { timer = setInterval(tick, every); timer.unref(); const first = setTimeout(tick, 20_000); first.unref(); }
  return { run, status, tick, tidy, dir, stop: () => clearInterval(timer) };
}
