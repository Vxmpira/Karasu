import fs from "node:fs";
import path from "node:path";
// Ports, oil and gas terminals and sea passages whose ship traffic is counted from Karasu's own ship feed.
// Pure logic, no network: index.mjs asks it for the counts, tests exercise it directly.
//
// Each place is a point on the map that fills itself: how many ships are reporting within `km` of it right now, by kind, and
// how many are stopped. Nothing here is typed in or estimated. A place is only sent when enough ships are heard there, because
// a count of two can mean a quiet port or thin coverage by the feed's shore stations, and the map should not guess which.
//
// ll is [longitude, latitude]. An id that matches a planned point in web/app/data.js fills that point in place.

export const PLACES = [
  // sea passages
  { id: "hormuz", name: "Strait of Hormuz", lab: "Hormuz", layer: "energy", kind: "passage", ll: [56.5, 26.2], km: 70 },
  { id: "bab", name: "Bab el-Mandeb", lab: "Bab el-Mandeb", layer: "energy", kind: "passage", ll: [43.3, 12.6], km: 70 },
  { id: "malacca", name: "Strait of Malacca", lab: "Malacca", layer: "energy", kind: "passage", ll: [101, 2.5], km: 80 },
  { id: "bosphorus", name: "Bosphorus", lab: "Bosphorus", layer: "energy", kind: "passage", ll: [29.05, 41.05], km: 30 },
  { id: "danish", name: "Danish Straits", lab: "Danish Straits", layer: "energy", kind: "passage", ll: [11, 55.6], km: 80 },
  { id: "cape", name: "Cape of Good Hope", lab: "Cape of Good Hope", layer: "energy", kind: "passage", ll: [18.5, -34.4], km: 80 },
  { id: "gibraltar", name: "Strait of Gibraltar", lab: "Gibraltar", layer: "goods", kind: "passage", ll: [-5.5, 35.97], km: 45 },
  { id: "dover", name: "Dover Strait", lab: "Dover Strait", layer: "goods", kind: "passage", ll: [1.5, 51.0], km: 40 },
  { id: "portsaid", name: "Port Said, the north end of the Suez Canal", lab: "Port Said", layer: "goods", kind: "passage", ll: [32.3, 31.26], km: 40 },
  // oil and gas terminals
  { id: "fujairah", name: "Fujairah anchorage", lab: "Fujairah", layer: "energy", kind: "terminal", ll: [56.36, 25.17], km: 45 },
  { id: "rastanura", name: "Ras Tanura terminal", lab: "Ras Tanura", layer: "energy", kind: "terminal", ll: [50.16, 26.64], km: 40 },
  { id: "kharg", name: "Kharg Island terminal", lab: "Kharg Island", layer: "energy", kind: "terminal", ll: [50.32, 29.24], km: 40 },
  { id: "basra", name: "Basra oil terminal", lab: "Basra", layer: "energy", kind: "terminal", ll: [48.81, 29.68], km: 40 },
  { id: "raslaffan", name: "Ras Laffan gas terminal", lab: "Ras Laffan", layer: "energy", kind: "terminal", ll: [51.55, 25.92], km: 40 },
  { id: "yanbu", name: "Yanbu terminal", lab: "Yanbu", layer: "energy", kind: "terminal", ll: [38.05, 24.05], km: 40 },
  { id: "novo", name: "Novorossiysk terminal", lab: "Novorossiysk", layer: "energy", kind: "terminal", ll: [37.8, 44.7], km: 40 },
  { id: "primorsk", name: "Primorsk terminal", lab: "Primorsk", layer: "energy", kind: "terminal", ll: [28.62, 60.35], km: 40 },
  { id: "loop", name: "Louisiana Offshore Oil Port", lab: "LOOP", layer: "energy", kind: "terminal", ll: [-90.03, 28.88], km: 40 },
  { id: "corpus", name: "Port of Corpus Christi", lab: "Corpus Christi", layer: "energy", kind: "terminal", ll: [-97.25, 27.82], km: 45 },
  // ports
  { id: "shanghai", name: "Port of Shanghai", lab: "Shanghai", layer: "goods", kind: "port", ll: [121.6, 31.2], km: 70 },
  { id: "ningbo", name: "Port of Ningbo", lab: "Ningbo", layer: "goods", kind: "port", ll: [121.85, 29.9], km: 45 },
  { id: "shenzhen", name: "Shenzhen and Hong Kong", lab: "Shenzhen and Hong Kong", layer: "goods", kind: "port", ll: [114.1, 22.5], km: 45 },
  { id: "qingdao", name: "Port of Qingdao", lab: "Qingdao", layer: "goods", kind: "port", ll: [120.32, 36.07], km: 40 },
  { id: "tianjin", name: "Port of Tianjin", lab: "Tianjin", layer: "goods", kind: "port", ll: [117.78, 38.98], km: 45 },
  { id: "busan", name: "Port of Busan", lab: "Busan", layer: "goods", kind: "port", ll: [129.04, 35.1], km: 40 },
  { id: "kaohsiung", name: "Port of Kaohsiung", lab: "Kaohsiung", layer: "goods", kind: "port", ll: [120.28, 22.61], km: 35 },
  { id: "tokyobay", name: "Tokyo Bay", lab: "Tokyo Bay", layer: "goods", kind: "port", ll: [139.78, 35.45], km: 45 },
  { id: "mumbai", name: "Nhava Sheva, Mumbai", lab: "Mumbai", layer: "goods", kind: "port", ll: [72.95, 18.95], km: 40 },
  { id: "colombo", name: "Port of Colombo", lab: "Colombo", layer: "goods", kind: "port", ll: [79.85, 6.95], km: 35 },
  { id: "jebelali", name: "Jebel Ali", lab: "Jebel Ali", layer: "goods", kind: "port", ll: [55.03, 25.0], km: 40 },
  { id: "durban", name: "Port of Durban", lab: "Durban", layer: "goods", kind: "port", ll: [31.03, -29.87], km: 35 },
  { id: "piraeus", name: "Port of Piraeus", lab: "Piraeus", layer: "goods", kind: "port", ll: [23.63, 37.94], km: 35 },
  { id: "genoa", name: "Port of Genoa", lab: "Genoa", layer: "goods", kind: "port", ll: [8.92, 44.4], km: 35 },
  { id: "valencia", name: "Port of Valencia", lab: "Valencia", layer: "goods", kind: "port", ll: [-0.32, 39.44], km: 35 },
  { id: "lehavre", name: "Port of Le Havre", lab: "Le Havre", layer: "goods", kind: "port", ll: [0.11, 49.48], km: 35 },
  { id: "antwerp", name: "Port of Antwerp", lab: "Antwerp", layer: "goods", kind: "port", ll: [4.35, 51.27], km: 30 },
  { id: "felixstowe", name: "Port of Felixstowe", lab: "Felixstowe", layer: "goods", kind: "port", ll: [1.33, 51.95], km: 30 },
  { id: "bremerhaven", name: "Port of Bremerhaven", lab: "Bremerhaven", layer: "goods", kind: "port", ll: [8.57, 53.55], km: 30 },
  { id: "hamburg", name: "Port of Hamburg", lab: "Hamburg", layer: "goods", kind: "port", ll: [9.95, 53.53], km: 30 },
  { id: "santos", name: "Port of Santos", lab: "Santos", layer: "goods", kind: "port", ll: [-46.3, -23.95], km: 40 },
  { id: "nynj", name: "Port of New York and New Jersey", lab: "New York and New Jersey", layer: "goods", kind: "port", ll: [-74.15, 40.67], km: 45 },
  { id: "norfolk", name: "Port of Virginia, Norfolk", lab: "Norfolk", layer: "goods", kind: "port", ll: [-76.33, 36.95], km: 40 },
  { id: "charleston", name: "Port of Charleston", lab: "Charleston", layer: "goods", kind: "port", ll: [-79.92, 32.78], km: 35 },
  { id: "neworleans", name: "New Orleans and the lower Mississippi", lab: "New Orleans", layer: "goods", kind: "port", ll: [-90.06, 29.93], km: 45 },
  { id: "oakland", name: "Oakland and San Francisco Bay", lab: "Oakland", layer: "goods", kind: "port", ll: [-122.33, 37.8], km: 40 },
  { id: "seatac", name: "Seattle and Tacoma", lab: "Seattle and Tacoma", layer: "goods", kind: "port", ll: [-122.4, 47.3], km: 50 },
  { id: "vancouver", name: "Port of Vancouver", lab: "Vancouver", layer: "goods", kind: "port", ll: [-123.11, 49.29], km: 40 }
];

/** Fewest ships heard at a place before it is put on the map. */
export const MIN_SHIPS = 5;

/** Every place with enough ships reporting near it, with the count by kind. `now` only matters for how long a ship has been stopped. */
const HOUR = 3600_000;
/** The counts get a memory: one sample an hour for every place, kept for 30 days in data/traffic.json.
    A sample is only taken while the feed is live and has been for a while, so an outage or a restart leaves a gap, never a false low.
    Every place is recorded, including those under the bar, so one that fills later already has a past. Hours are counted since 1970. */
export function trafficLog(dataDir, { keepDays = 30 } = {}) {
  const file = path.join(dataDir, "traffic.json"); let log = {};
  try { const j = JSON.parse(fs.readFileSync(file, "utf8")); if (j && typeof j === "object" && !Array.isArray(j)) log = j; } catch { /* the first run has no file */ }
  /** The sample nearest to an hour, if one was taken within 90 minutes of it. */
  const nearest = (a, h) => { let best = null; for (let i = a.length - 1; i >= 0 && a[i][0] >= h - 1; i--) if (Math.abs(a[i][0] - h) <= 1 && (!best || Math.abs(a[i][0] - h) < Math.abs(best[0] - h))) best = a[i]; return best; };
  return {
    take(fleet, now = Date.now()) {
      const h = Math.floor(now / HOUR), cut = h - keepDays * 24;
      for (const p of PLACES) {
        const r = fleet.near(p.ll[1], p.ll[0], p.km, now), n = r.tanker.n + r.cargo.n + r.other.n, a = (log[p.id] ||= []);
        if (a.length && a[a.length - 1][0] === h) a[a.length - 1][1] = n; else a.push([h, n]);
        while (a.length && a[0][0] < cut) a.shift();
      }
      try { const tmp = file + ".tmp"; fs.writeFileSync(tmp, JSON.stringify(log)); fs.renameSync(tmp, file); } catch { /* the next hour tries again */ }
    },
    /** What a place's card needs: the count about a day and about a week before, and the last seven days hour by hour, empty where no sample was taken. */
    past(id, now = Date.now()) {
      const a = log[id]; if (!a || !a.length) return {};
      const h = Math.floor(now / HOUR), d1 = nearest(a, h - 24), d7 = nearest(a, h - 168), from = h - 167, by = new Map(a.filter((x) => x[0] >= from).map((x) => [x[0], x[1]])), hist = [];
      for (let t = from; t <= h; t++) hist.push(by.has(t) ? by.get(t) : null);
      return { ...(d1 ? { d1: d1[1] } : {}), ...(d7 ? { d7: d7[1] } : {}), ...(hist.filter((v) => v !== null).length >= 24 ? { hist, from: from * HOUR } : {}) };
    },
    samples: (id) => (log[id] || []).length,
  };
}

export function traffic(fleet, { min = MIN_SHIPS, now = Date.now() } = {}) {
  const out = [];
  for (const p of PLACES) {
    const r = fleet.near(p.ll[1], p.ll[0], p.km, now), n = r.tanker.n + r.cargo.n + r.other.n;
    if (n < min) continue;
    out.push({ id: p.id, name: p.name, lab: p.lab, layer: p.layer, kind: p.kind, ll: p.ll, km: p.km, n, tanker: r.tanker.n, cargo: r.cargo.n, other: r.other.n, stopped: r.tanker.stopped + r.cargo.stopped + r.other.stopped });
  }
  return out;
}
