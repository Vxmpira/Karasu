// Ship registry details from VesselFinder's Vessel Particulars API (MasterData): a ship's owner, manager, builder,
// design draught, deadweight and capacity, found by its IMO number.
//
// Credits cost money: 3 credits per ship found, nothing for a ship VesselFinder has no record of. So the server asks
// only when a paid member presses "Look up registry" on a ship's card, keeps every answer on disk (particulars change
// rarely, so a record is asked again only after REFRESH_DAYS), checks the IMO number's check digit before spending
// anything, and stops for the day at VESSEL_PER_DAY ships. A record already on disk costs nothing to show again.
//
// Terms, from VesselFinder's reply to the owner on Dec 14th, 2026: the data may be shown to Karasu's own customers but
// not resold or provided freely to the public. So it is shown to paid members only, on the ship card, and never on a
// public page, in the daily digest, in alerts or in Discord posts.
//
// VESSEL_API_KEY is the VesselFinder "userkey". Credits are bought from VesselFinder and last 12 months.
//
// STATUS: written from VesselFinder's reply (the sample request and answer in it) and tested against stand-ins.
// Not yet run against api.vesselfinder.com from the server.

import fs from "node:fs";
import path from "node:path";

const BASE = "https://api.vesselfinder.com/masterdata";
const DAY = 86_400_000;
const REFRESH_DAYS = 120, MISS_DAYS = 30;
export const CREDITS_PER_SHIP = 3;

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);
const pos = (v) => { const n = num(v); return n && n > 0 ? n : null; };
const txt = (v) => { const s = String(v ?? "").trim(); return s && s !== "-" ? s.slice(0, 120) : null; };

/** A real IMO ship number: seven digits whose last is the check digit (the first six weighted 7 down to 2, summed, last digit). */
export function goodImo(v) {
  const s = String(v ?? "").trim(); if (!/^\d{7}$/.test(s)) return false;
  let sum = 0; for (let i = 0; i < 6; i++) sum += Number(s[i]) * (7 - i);
  return sum % 10 === Number(s[6]);
}

/** One MASTERDATA record as the card needs it. VesselFinder writes the fields in capitals. */
export function readRecord(m) {
  if (!m || typeof m !== "object") return null;
  const imo = String(m.IMO ?? "").trim(); if (!goodImo(imo)) return null;
  return {
    imo, name: txt(m.NAME), flag: txt(m.FLAG), type: txt(m.TYPE), built: pos(m.BUILT), builder: txt(m.BUILDER),
    owner: txt(m.OWNER), manager: txt(m.MANAGER), cls: txt(m.CLASS),
    length: pos(m.LENGTH), beam: pos(m.BEAM), maxDraught: pos(m.MAXDRAUGHT),
    gt: pos(m.GT), nt: pos(m.NT), dwt: pos(m.DWT), teu: pos(m.TEU), crude: pos(m.CRUDE), gas: pos(m.GAS),
  };
}

/** The records in an answer. The sample shows {"MASTERDATA": {...}}; a list of those is read the same way. */
export function readAnswer(j) {
  const list = Array.isArray(j) ? j : j ? [j] : [];
  return list.map((x) => readRecord(x && (x.MASTERDATA || x.masterdata || x))).filter(Boolean);
}

/** How loaded a ship looks: its draught now set against its design draught. An estimate, worded as one. */
export function loadOf(draught, maxDraught) {
  const d = num(draught), m = num(maxDraught); if (!d || !m || d <= 0 || m <= 0) return null;
  const r = Math.min(d / m, 1.1);
  return { ratio: Math.round(r * 100) / 100, label: r >= 0.85 ? "Loaded" : r >= 0.65 ? "Partly loaded" : "Light, likely empty or in ballast" };
}

export function startVessels({ env = process.env, dataDir = null, log = () => {}, fetchFn = globalThis.fetch, now = () => Date.now() } = {}) {
  const key = String(env.VESSEL_API_KEY || "").trim();
  const perDay = Math.max(0, Math.floor(num(env.VESSEL_PER_DAY) ?? 50));
  const file = dataDir ? path.join(dataDir, "vessels.json") : null;
  let kept = {}; // imo -> { at, rec } (rec null: VesselFinder has no record)
  try { if (file && fs.existsSync(file)) kept = JSON.parse(fs.readFileSync(file, "utf8")).kept || {}; } catch (e) { log("vessels: could not read " + file + ": " + e.message); }
  let spent = [], error = "", errorAt = 0, lastOk = 0, found = 0, missed = 0, timer = null;
  const asking = new Map();

  const save = () => {
    if (!file || timer) return;
    timer = setTimeout(() => {
      timer = null;
      try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + ".tmp", JSON.stringify({ kept })); fs.renameSync(file + ".tmp", file); } catch (e) { log("vessels: could not save: " + e.message); }
    }, 200); timer.unref?.();
  };
  const today = () => { const t = now(); spent = spent.filter((x) => t - x < DAY); return spent.length; };
  const fresh = (k) => k && now() - k.at < (k.rec ? REFRESH_DAYS : MISS_DAYS) * DAY;

  /** What is on disk for a ship, without asking VesselFinder. */
  function cached(imo) { const k = kept[String(imo)]; return k ? { rec: k.rec, at: k.at } : null; }

  /** The record for a ship, asking VesselFinder if it is not on disk. Spends credits only when it asks and the ship is found. */
  async function lookup(imo) {
    imo = String(imo ?? "").trim();
    if (!goodImo(imo)) return { ok: false, error: "That ship's IMO number is not a valid one, so there is nothing to look up." };
    const k = kept[imo];
    if (fresh(k)) return { ok: true, rec: k.rec, at: k.at };
    if (!key) return { ok: false, off: true, error: "The ship registry is not switched on yet." };
    if (today() >= perDay) return { ok: false, limit: true, error: "The registry has reached today's lookup limit. Try again tomorrow." };
    if (asking.has(imo)) return asking.get(imo);
    const p = (async () => {
      spent.push(now());
      try {
        const r = await fetchFn(`${BASE}?${new URLSearchParams({ userkey: key, imo })}`, { headers: { accept: "application/json" } });
        const body = await r.text();
        let j = null; try { j = JSON.parse(body); } catch { /* not JSON */ }
        const said = j && !Array.isArray(j) && (j.error || j.Error || j.message);
        if (!r.ok || said) {
          error = r.status === 401 || r.status === 403 ? "VesselFinder refused the key in VESSEL_API_KEY." : "VesselFinder answered " + r.status + (said ? ": " + String(said).slice(0, 160) : "") + ".";
          errorAt = now(); spent.pop(); log("vessels: " + error);
          return { ok: false, error: "The registry could not be reached just now." };
        }
        const recs = readAnswer(j), rec = recs.find((x) => x.imo === imo) || null;
        kept[imo] = { at: now(), rec }; save();
        if (rec) found++; else { missed++; spent.pop(); }
        error = ""; lastOk = now();
        return { ok: true, rec, at: kept[imo].at };
      } catch (e) {
        spent.pop(); error = "Could not reach VesselFinder: " + e.message; errorAt = now(); log("vessels: " + error);
        return { ok: false, error: "The registry could not be reached just now." };
      } finally { asking.delete(imo); }
    })();
    asking.set(imo, p);
    return p;
  }

  function status() {
    const recs = Object.values(kept);
    return { on: Boolean(key), perDay, usedToday: today(), creditsToday: today() * CREDITS_PER_SHIP, kept: recs.filter((k) => k.rec).length, notFound: recs.filter((k) => !k.rec).length, found, missed, lastOk, error, errorAt };
  }
  function stop() { if (timer) { clearTimeout(timer); timer = null; } }

  return { cached, lookup, status, stop, flush: () => { if (timer) { clearTimeout(timer); timer = null; } if (file) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify({ kept })); } } };
}
