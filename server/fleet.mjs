// In-memory picture of the world's ships, built from AIS messages.
// Pure logic, no network: ais.mjs feeds it, index.mjs reads it, tests exercise it directly.

const HOUR = 3_600_000;
// A world-wide subscription brings many messages a second. Two minutes with none means the feed was away, not the ships.
const GAP = 2 * 60_000;

/** AIS ship type code (0 to 99) to the groups the terminal draws. */
export function shipType(code) {
  const c = Number(code) || 0;
  if (c >= 80 && c <= 89) return "Tanker";
  if (c >= 70 && c <= 79) return "Cargo";
  if (c >= 60 && c <= 69) return "Passenger";
  if (c === 30) return "Fishing";
  if (c === 31 || c === 32 || c === 52) return "Tug";
  return "Other";
}

// First three digits of an MMSI name the flag state. A short table of the largest registries.
const MID = { 201: "Albania", 205: "Belgium", 209: "Cyprus", 210: "Cyprus", 211: "Germany", 212: "Cyprus", 215: "Malta", 218: "Germany", 219: "Denmark", 220: "Denmark", 224: "Spain", 225: "Spain", 226: "France", 227: "France", 228: "France", 229: "Malta", 230: "Finland", 232: "United Kingdom", 233: "United Kingdom", 234: "United Kingdom", 235: "United Kingdom", 236: "Gibraltar", 237: "Greece", 239: "Greece", 240: "Greece", 241: "Greece", 244: "Netherlands", 245: "Netherlands", 246: "Netherlands", 247: "Italy", 248: "Malta", 249: "Malta", 255: "Madeira", 256: "Malta", 257: "Norway", 258: "Norway", 259: "Norway", 261: "Poland", 263: "Portugal", 265: "Sweden", 266: "Sweden", 271: "Turkey", 272: "Ukraine", 273: "Russia", 303: "United States", 304: "Antigua and Barbuda", 305: "Antigua and Barbuda", 308: "Bahamas", 309: "Bahamas", 310: "Bermuda", 311: "Bahamas", 316: "Canada", 319: "Cayman Islands", 338: "United States", 345: "Mexico", 351: "Panama", 352: "Panama", 353: "Panama", 354: "Panama", 355: "Panama", 356: "Panama", 357: "Panama", 366: "United States", 367: "United States", 368: "United States", 369: "United States", 370: "Panama", 371: "Panama", 372: "Panama", 373: "Panama", 374: "Panama", 403: "Saudi Arabia", 412: "China", 413: "China", 414: "China", 416: "Taiwan", 419: "India", 422: "Iran", 428: "Israel", 431: "Japan", 432: "Japan", 440: "South Korea", 441: "South Korea", 447: "Kuwait", 461: "Oman", 463: "Pakistan", 466: "Qatar", 470: "United Arab Emirates", 471: "United Arab Emirates", 477: "Hong Kong", 503: "Australia", 512: "New Zealand", 525: "Indonesia", 533: "Malaysia", 538: "Marshall Islands", 548: "Philippines", 563: "Singapore", 564: "Singapore", 565: "Singapore", 566: "Singapore", 567: "Thailand", 574: "Vietnam", 577: "Vanuatu", 620: "Comoros", 636: "Liberia", 637: "Liberia", 657: "Nigeria", 667: "Sierra Leone", 671: "Togo", 677: "Tanzania", 710: "Brazil", 725: "Chile" };
export function flagFromMmsi(mmsi) { return MID[String(mmsi).slice(0, 3)] || null; }

const text = (v) => (typeof v === "string" ? v.replace(/@+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) : "");
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);

export class Fleet {
  constructor({ silentAfterH = 6, dropAfterH = 72 } = {}) {
    this.ships = new Map();
    this.silentAfter = silentAfterH * HOUR;
    this.dropAfter = dropAfterH * HOUR;
    this.messages = 0;
    this.lastAt = 0;
    // Stretches when the feed itself was away, as [from, to]. A ship is not "silent" for time nobody was listening.
    this.gaps = [];
  }

  /** Apply one aisstream envelope. Returns the ship it touched, or null if the message was not usable. */
  apply(env, now = Date.now()) {
    if (!env || typeof env !== "object" || !env.Message) return null;
    const meta = env.MetaData || {};
    const body = env.Message[env.MessageType] || {};
    const mmsi = String(meta.MMSI ?? body.UserID ?? "");
    if (!/^\d{9}$/.test(mmsi)) return null;
    let s = this.ships.get(mmsi);
    if (!s) { s = { id: mmsi, name: "", type: "Other", sog: 0, cog: 0, hdg: null, nav: null, flag: flagFromMmsi(mmsi), ts: 0, still: null }; this.ships.set(mmsi, s); }
    const metaName = text(meta.ShipName);
    if (metaName && !s.name) s.name = metaName;

    if (env.MessageType === "PositionReport") {
      const lat = num(body.Latitude ?? meta.Latitude ?? meta.latitude), lon = num(body.Longitude ?? meta.Longitude ?? meta.longitude);
      if (lat === null || lon === null || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null; // 91 and 181 mean "not available"
      s.lat = lat; s.lon = lon;
      const sog = num(body.Sog); s.sog = sog === null || sog > 102 ? 0 : sog;          // 102.3 means "not available"
      const cog = num(body.Cog); if (cog !== null && cog < 360) s.cog = cog;            // 360 means "not available"
      const hdg = num(body.TrueHeading); s.hdg = hdg !== null && hdg < 360 ? hdg : null; // 511 means "not available"
      s.nav = num(body.NavigationalStatus);
      s.ts = now;
      if (s.sog < 0.5) { if (!s.still) s.still = now; } else s.still = null;
    } else if (env.MessageType === "ShipStaticData") {
      const name = text(body.Name); if (name) s.name = name;
      s.typeCode = num(body.Type); s.type = shipType(s.typeCode);
      const imo = num(body.ImoNumber); if (imo) s.imo = String(imo);
      const call = text(body.CallSign); if (call) s.callsign = call;
      const dest = text(body.Destination); if (dest) s.dest = dest;
      const dr = num(body.MaximumStaticDraught); if (dr) s.draught = dr;
      const d = body.Dimension || {};
      const len = (num(d.A) || 0) + (num(d.B) || 0), beam = (num(d.C) || 0) + (num(d.D) || 0);
      if (len) s.len = len; if (beam) s.beam = beam;
      const e = body.Eta || {};
      if (num(e.Month) && num(e.Day)) s.eta = `${String(e.Month).padStart(2, "0")}-${String(e.Day).padStart(2, "0")} ${String(num(e.Hour) ?? 0).padStart(2, "0")}:${String(num(e.Minute) ?? 0).padStart(2, "0")} UTC`;
    } else return null;
    if (this.lastAt && now - this.lastAt > GAP) { this.gaps.push([this.lastAt, now]); if (this.gaps.length > 200) this.gaps.shift(); }
    this.messages++; this.lastAt = now;
    return s;
  }

  get(id) { return this.ships.get(String(id)) || null; }
  /** Ships whose name holds the text, or whose IMO number or MMSI is the number given. An exact name comes first, then names that start with it. */
  find(q, limit = 8) {
    const t = String(q || "").trim().toUpperCase().replace(/\s+/g, " "); if (t.length < 3) return [];
    const number = /^\d{7,9}$/.test(t), out = [];
    for (const s of this.ships.values()) {
      if (s.lat === undefined) continue;
      const name = String(s.name || "").toUpperCase(), rank = number ? (String(s.id) === t || String(s.imo || "") === t ? 0 : -1) : !name ? -1 : name === t ? 0 : name.startsWith(t) ? 1 : name.includes(t) ? 2 : -1;
      if (rank >= 0) out.push([rank, s]);
    }
    return out.sort((a, b) => a[0] - b[0] || String(a[1].name).localeCompare(String(b[1].name))).slice(0, limit).map((x) => x[1]);
  }

  /** Ships with a known position inside the box [west, south, east, north].
      When more ships match than `limit`, the ones returned are spread over the whole box and over every kind of ship, so a wide
      view shows where ships are and what they are. The same ships are picked from one call to the next while they stay put.
      `by` counts every match by group, so the page can say how many it is not drawing. */
  query({ bbox = [-180, -90, 180, 90], limit = 1500, types = null, stopped = false, only = null } = {}) {
    const [w, s0, e, n] = bbox, wrap = w > e, out = [], by = { Tanker: 0, Cargo: 0, Other: 0 };
    const group = (x) => (x.type === "Tanker" ? 0 : x.type === "Cargo" ? 1 : 2);
    for (const s of this.ships.values()) {
      if (s.lat === undefined || s.lat < s0 || s.lat > n) continue;
      if (wrap ? s.lon < w && s.lon > e : s.lon < w || s.lon > e) continue;
      if (types && !types.includes(s.type) && !(types.includes("Other") && group(s) === 2)) continue;
      if (stopped && !(s.sog < 0.5)) continue;
      if (only && !only(s)) continue;
      by[group(s) === 0 ? "Tanker" : group(s) === 1 ? "Cargo" : "Other"]++; out.push(s);
    }
    const order = (a, b) => group(a) - group(b) || b.ts - a.ts;
    if (out.length <= limit) return { total: this.ships.size, matched: out.length, by, ships: out.sort(order) };
    // A grid over the box. Every cell with a ship in it gets one, and the rest of the limit is shared out by how many ships
    // each cell holds, so a busy port still looks busy. Inside a cell, tankers and cargo ships count double against the rest,
    // and every kind present is kept. Ships are picked by a fixed scramble of their id, so the pick does not flicker.
    const W = [2, 2, 1], span = (wrap ? 360 - w + e : e - w) || 1, tall = n - s0 || 1; let cells, COLS = 80, ROWS = 44;
    const mix = (v) => { let h = Math.imul(v ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return (h ^ (h >>> 16)) >>> 0; };
    // The grid is made coarser until most of the limit is left to share out by how busy each cell is.
    for (;;) {
      cells = new Map();
      for (const s of out) {
        const cx = Math.min(COLS - 1, Math.floor((((s.lon - w) % 360 + 360) % 360) / span * COLS)), cy = Math.min(ROWS - 1, Math.floor((s.lat - s0) / tall * ROWS)), key = cy * COLS + cx;
        let c = cells.get(key); if (!c) { c = { key, g: [[], [], []], n: 0, quota: 1 }; cells.set(key, c); }
        c.g[group(s)].push(s); c.n++;
      }
      if (cells.size <= limit * 0.4 || COLS <= 5) break;
      COLS = Math.ceil(COLS / 2); ROWS = Math.ceil(ROWS / 2);
    }
    let list = [...cells.values()].sort((a, b) => mix(a.key) - mix(b.key));
    if (list.length > limit) list = list.slice(0, limit);
    else {
      const spare = limit - list.length, extra = out.length - list.length; let given = list.length;
      for (const c of list) { c.quota = 1 + Math.floor(spare * (c.n - 1) / extra); given += c.quota - 1; }
      for (let i = 0; given < limit && i < list.length * 4; i++) { const c = list[i % list.length]; if (c.quota < c.n) { c.quota++; given++; } }
    }
    const picked = [];
    for (const c of list) {
      const len = c.g.map((g) => g.length), tot = len[0] * W[0] + len[1] * W[1] + len[2] * W[2], take = len.map((l, i) => (l ? Math.min(l, Math.max(1, Math.round(c.quota * l * W[i] / tot))) : 0));
      let sum = take[0] + take[1] + take[2];
      // rounding can miss the quota by one or two: trim the kind holding the most, or top up the kind with the most left over
      while (sum > c.quota) { const i = take[2] > 1 || (take[0] <= 1 && take[1] <= 1 && take[2]) ? 2 : take[1] >= take[0] ? 1 : 0; take[i]--; sum--; }
      while (sum < c.quota) { let i = -1; for (let k = 0; k < 3; k++) if (take[k] < len[k] && (i < 0 || len[k] - take[k] > len[i] - take[i])) i = k; if (i < 0) break; take[i]++; sum++; }
      for (let i = 0; i < 3; i++) { if (!take[i]) continue; const g = take[i] < len[i] ? c.g[i].sort((a, b) => mix(Number(a.id.slice(-7))) - mix(Number(b.id.slice(-7)))) : c.g[i]; for (let k = 0; k < take[i]; k++) picked.push(g[k]); }
    }
    return { total: this.ships.size, matched: out.length, by, ships: picked.sort(order) };
  }

  /** Count ships within `km` of a point, split by type and by moving or stopped, with the longest-stopped named. */
  near(lat, lon, km = 80, now = Date.now()) {
    const r = { km, tanker: { n: 0, stopped: 0 }, cargo: { n: 0, stopped: 0 }, other: { n: 0, stopped: 0 }, longest: [] };
    const rad = Math.PI / 180, dLat = km / 111.2, dLon = dLat / Math.max(0.2, Math.cos(lat * rad));
    for (const s of this.ships.values()) {
      if (s.lat === undefined || Math.abs(s.lat - lat) > dLat || Math.abs(s.lon - lon) > dLon) continue;
      const a = Math.sin(((s.lat - lat) * rad) / 2) ** 2 + Math.cos(lat * rad) * Math.cos(s.lat * rad) * Math.sin(((s.lon - lon) * rad) / 2) ** 2;
      if (2 * 6371 * Math.asin(Math.sqrt(a)) > km) continue;
      const g = s.type === "Tanker" ? r.tanker : s.type === "Cargo" ? r.cargo : r.other;
      g.n++;
      if (s.sog < 0.5) { g.stopped++; if (s.still) r.longest.push({ id: s.id, name: s.name, type: s.type, hours: (now - s.still) / 3_600_000 }); }
    }
    r.longest.sort((x, y) => y.hours - x.hours); r.longest = r.longest.slice(0, 3);
    return r;
  }

  /** Forget ships that have been silent longer than the drop window. */
  prune(now = Date.now()) {
    let n = 0;
    for (const [k, s] of this.ships) if (now - s.ts > this.dropAfter) { this.ships.delete(k); n++; }
    this.gaps = this.gaps.filter((g) => now - g[1] < this.dropAfter);
    return n;
  }

  /** Everything needed to put the picture back after a restart: every ship with a position, exactly as it was last heard. */
  dump() { return { v: 1, lastAt: this.lastAt, gaps: this.gaps, ships: [...this.ships.values()].filter((s) => s.lat !== undefined) }; }

  /** Puts a saved picture back. Nothing is changed or guessed: a ship comes back where it was last heard, with the time it was heard.
      Ships already past the drop window are left out. Returns how many came back. */
  load(d, now = Date.now()) {
    if (!d || d.v !== 1 || !Array.isArray(d.ships)) return 0;
    let n = 0;
    for (const s of d.ships) {
      if (!s || !/^\d{9}$/.test(String(s.id)) || !Number.isFinite(s.ts) || !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
      if (s.ts > now || now - s.ts > this.dropAfter || this.ships.has(String(s.id))) continue;
      this.ships.set(String(s.id), s); n++;
    }
    if (Number.isFinite(d.lastAt) && d.lastAt <= now && d.lastAt > this.lastAt) this.lastAt = d.lastAt;
    if (Array.isArray(d.gaps)) this.gaps = d.gaps.filter((g) => Array.isArray(g) && Number.isFinite(g[0]) && Number.isFinite(g[1]) && g[1] > g[0] && now - g[1] < this.dropAfter).concat(this.gaps);
    return n;
  }
}
