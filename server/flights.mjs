// Cargo flights for the map, from adsb.lol, a free, open network of volunteer ADS-B receivers.
//
// TERMS (checked Dec 14th, 2026, on adsb.lol's own API docs):
//   - The API is open to everyone with no key. Without a key it allows 500 requests a day per IP address.
//     A free key (adsb.lol/mmb) raises that to 1,000 a day; a key earned by running a receiver to 7,200.
//     Over the limit it answers 429 with Retry-After.
//   - The data is published under the Open Database License 1.0 (ODbL). That allows use in a commercial product.
//     Showing positions on a map is a "produced work" under the ODbL: it needs a visible credit to adsb.lol and the
//     license, which the map and every plane's card carry. If Karasu ever published the collected positions as a
//     dataset of its own, that dataset would have to be offered under the ODbL too. Karasu does not.
//
// HOW IT WORKS
//   adsb.lol has no "every aircraft" call, but it can list every aircraft of one type worldwide in one request.
//   Freighters fly a small set of types, so the server asks for those types in turn, keeps the planes whose
//   callsign belongs to a dedicated cargo airline, and spreads the requests over the day so it never passes the
//   daily limit. With no key and seven types, each type is asked about every 21 minutes or so. Between answers the
//   map moves each plane along its last reported speed and heading, and says the position is estimated.
//   The planes are kept in memory only. A restart asks for every type again within a minute.
//
// What is left out on purpose: planes on the ground, military aircraft, and aircraft whose owners asked to be
//   hidden (adsb.lol marks these as LADD or PIA). Passenger airlines also fly freighters under their own callsigns
//   (Emirates SkyCargo flies as UAE, like Emirates' passenger jets), so those can't be told apart and are not shown.
//
// STATUS: written from adsb.lol's published API schema and tested against stand-ins. Not yet run against
// api.adsb.lol from the server: the first run is the test, and the owner page shows what it found.

const BASE = "https://api.adsb.lol";
const DAY = 864e5;

/** Aircraft types that freighters fly, by ICAO type code. Each one is one request per round. */
export const TYPES = ["B748", "B744", "B77L", "MD11", "B763", "A306", "B752"];

/** Dedicated cargo airlines, by the ICAO code that starts their callsigns, with a ticker where one trades in the US. */
export const OPS = {
  FDX: ["FedEx Express", "FDX"], UPS: ["UPS Airlines", "UPS"],
  GTI: ["Atlas Air"], ABX: ["ABX Air"], ATN: ["Air Transport International"], CKS: ["Kalitta Air"], PAC: ["Polar Air Cargo"],
  NCR: ["National Airlines"], WGN: ["Western Global Airlines"], AJT: ["Amerijet International"],
  CLX: ["Cargolux"], ICV: ["Cargolux Italia"], GEC: ["Lufthansa Cargo"], BOX: ["AeroLogic"], MPH: ["Martinair Cargo"],
  BCS: ["European Air Transport (DHL)"], DHK: ["DHL Air UK"], DAE: ["DHL Aero Expreso"], TAY: ["ASL Airlines Belgium"], ABR: ["ASL Airlines Ireland"],
  NPT: ["West Atlantic"], MNB: ["MNG Airlines"], ABW: ["AirBridgeCargo"],
  CAO: ["Air China Cargo"], CKK: ["China Cargo Airlines"], CSS: ["SF Airlines"], YZR: ["Yangtze River Airlines"],
  NCA: ["Nippon Cargo Airlines"], SQC: ["Singapore Airlines Cargo"], LCO: ["LATAM Cargo Chile"], TPA: ["Avianca Cargo"],
};

/** What adsb.lol's dbFlags bits mean: 1 military, 4 PIA (privacy address), 8 LADD (owner asked to be hidden). */
const HIDE = 1 | 4 | 8;

/** One aircraft object from adsb.lol, turned into a plane row, or null when it is not a cargo flight we can place. */
export function readPlane(a, at) {
  if (!a || typeof a !== "object") return null;
  const cs = String(a.flight || "").trim().toUpperCase();
  const op = /^[A-Z]{3}/.test(cs) ? cs.slice(0, 3) : "";
  if (!OPS[op]) return null;
  if ((Number(a.dbFlags) || 0) & HIDE) return null;
  if (a.alt_baro === "ground" || a.ground === true) return null;
  const lat = Number(a.lat), lon = Number(a.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const seen = Number.isFinite(Number(a.seen_pos)) ? Number(a.seen_pos) : Number(a.seen) || 0;
  if (seen > 600) return null; // a position over ten minutes old at the time of the answer is not worth moving on from
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const trk = num(a.track) ?? num(a.true_heading) ?? num(a.mag_heading);
  return {
    hex: String(a.hex || "").toLowerCase(), cs, op, reg: a.r ? String(a.r) : "", type: a.t ? String(a.t) : "", desc: a.desc ? String(a.desc) : "",
    lat, lon, alt: num(a.alt_baro), gs: num(a.gs), trk, ts: at - Math.round(seen * 1000),
  };
}

export function startFlights({ env = {}, log = console.log, fetchFn = fetch, now = Date.now, auto = true, types = TYPES, firstGapMs = 4000 } = {}) {
  const key = String(env.ADSB_LOL_KEY || "").trim();
  const off = /^(off|0|false|no)$/i.test(String(env.FLIGHTS || "").trim());
  // Stay a little under the daily limit, so a restart or two in a day never runs into it.
  const perDay = Math.max(24, Number(env.FLIGHTS_PER_DAY) || (key ? 950 : 470));
  const every = Math.ceil(DAY / perDay);
  const byType = new Map(); // type -> { at, planes: [] }
  const state = { lastOk: 0, error: null, errorAt: 0, calls: [], next: 0, until: 0, timer: null, stopped: false };

  function planes() { const out = []; for (const v of byType.values()) out.push(...v.planes); return out; }
  function callsToday() { const t = now(); state.calls = state.calls.filter((c) => t - c < DAY); return state.calls.length; }

  async function ask(type) {
    if (callsToday() >= perDay) { state.error = "Daily limit reached, waiting"; state.errorAt = now(); return false; }
    state.calls.push(now());
    let res;
    try {
      res = await fetchFn(`${BASE}/v2/type/${encodeURIComponent(type)}`, { headers: { accept: "application/json", ...(key ? { "x-api-key": key } : {}) } });
    } catch (e) { state.error = "adsb.lol did not answer: " + e.message; state.errorAt = now(); return false; }
    if (res.status === 429) {
      const wait = Math.min(6 * 3600, Math.max(60, Number(res.headers && res.headers.get ? res.headers.get("retry-after") : 0) || 600));
      state.until = now() + wait * 1000; state.error = `adsb.lol says too many requests today; waiting ${Math.round(wait / 60)} minutes`; state.errorAt = now();
      log("[flights] " + state.error); return false;
    }
    if (res.status === 401 || res.status === 403) { state.error = key ? "adsb.lol refused the key in ADSB_LOL_KEY" : `adsb.lol refused the request (HTTP ${res.status})`; state.errorAt = now(); log("[flights] " + state.error); return false; }
    if (!res.ok) { state.error = `adsb.lol answered HTTP ${res.status}`; state.errorAt = now(); return false; }
    let j; try { j = await res.json(); } catch { state.error = "adsb.lol sent something that is not JSON"; state.errorAt = now(); return false; }
    const at = Number(j.now) || now();
    const list = (Array.isArray(j.ac) ? j.ac : []).map((a) => readPlane(a, at)).filter(Boolean);
    byType.set(type, { at, planes: list });
    state.lastOk = now(); state.error = null;
    return true;
  }

  let turn = 0;
  async function tick() {
    if (state.stopped) return;
    const t = now();
    if (t >= state.until) { const type = types[turn % types.length]; turn++; await ask(type); }
    if (state.stopped) return;
    // The first round goes quickly so the map fills after a restart; after that the requests are spread over the day.
    const gap = now() < state.until ? Math.max(firstGapMs, state.until - now()) : turn < types.length ? firstGapMs : every;
    state.next = now() + gap;
    state.timer = setTimeout(tick, gap); if (state.timer.unref) state.timer.unref();
  }
  if (!off && auto) { state.timer = setTimeout(tick, 1500); if (state.timer.unref) state.timer.unref(); }

  return {
    on: !off,
    /** What /api/flights sends: compact rows plus what the map needs to say how fresh they are. */
    view() {
      if (off) return { on: false, planes: [] };
      const list = planes(), round = (v, p) => Math.round(v * p) / p, at = now();
      return {
        on: true, at, cycleMin: Math.round((every * types.length) / 60000), lastOk: state.lastOk || null,
        ops: OPS,
        // [hex, lon, lat, altitude ft, ground speed kt, track deg, seconds since the position, callsign, type, registration, description]
        planes: list.map((p) => [p.hex, round(p.lon, 1e4), round(p.lat, 1e4), p.alt, p.gs, p.trk, Math.max(0, Math.round((at - p.ts) / 1000)), p.cs, p.type, p.reg, p.desc]),
        credit: "Flight data from adsb.lol contributors, under the Open Database License (ODbL)",
      };
    },
    status() {
      return { on: !off, key: Boolean(key), perDay, everyMin: Math.round(every / 6000) / 10, cycleMin: Math.round((every * types.length) / 60000), types, planes: planes().length, typesHeard: byType.size, lastOk: state.lastOk || null, error: state.error, errorAt: state.errorAt || null, callsToday: callsToday(), next: state.next || null };
    },
    tick, ask,
    stop() { state.stopped = true; clearTimeout(state.timer); },
  };
}
