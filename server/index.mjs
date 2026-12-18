// Karasu server: the public site, accounts, the gated terminal and the live data behind it.
import express from "express";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { Fleet } from "./fleet.mjs";
import { traffic, trafficLog, MIN_SHIPS } from "./places.mjs";
import { siteCache } from "./sites.mjs";
import { startAis } from "./ais.mjs";
import { startBackups } from "./backup.mjs";
import { startAlerts } from "./alerts.mjs";
import { Store } from "./store.mjs";
import { authRoutes, readCookie, limiter } from "./auth.mjs";
import { adminRoutes } from "./admin.mjs";
import { startFeeds } from "./feeds.mjs";
import { startFilings } from "./filings.mjs";
import { startListings } from "./listings.mjs";
import { startStocks } from "./stocks.mjs";
import { startFlights } from "./flights.mjs";
import { startVessels } from "./vessels.mjs";
import { startReader } from "./reader.mjs";
import { startBilling } from "./billing.mjs";
import { startMail } from "./mail.mjs";
import { startDigest } from "./digest.mjs";
import { startDaily } from "./daily.mjs";
import { startWorldAlerts } from "./worldalerts.mjs";
import { startDrafts } from "./drafts.mjs";
import { newest, publicStats, unlock, unlocks } from "./growth.mjs";
import { publicPoints, publicShips, companyIndex, companyBody, companyTitle, companyDesc, peersOf, pointsFor, directoryBody, letterOf } from "./public.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const web = path.join(root, "web"), appDir = path.join(web, "app");
const siteView = siteCache(path.join(root, "server", "geo", "places.json"));

/** Reads web/app/data.js and returns what a paid account sees and what a free account sees. */
export function loadTerminalData(file = path.join(appDir, "data.js")) {
  const box = { window: {} }; vm.runInNewContext(fs.readFileSync(file, "utf8"), box, { timeout: 3000 });
  const paid = JSON.parse(JSON.stringify(box.window.KARASU)), free = JSON.parse(JSON.stringify(paid));
  for (const p of free.points) {
    if (!p.hot) continue;
    for (const k of ["read", "readLabel", "tone", "horizon", "checks"]) delete p[k];
    p.tied = (p.tied || []).map((t) => [t[0], "?", ""]); p.corr = [];
  }
  for (const t of Object.values(free.tickers)) { delete t.read; delete t.steps; }
  for (const d of Object.values(free.desks)) { d.read = { label: "", tone: "flat", weight: "", horizon: "", text: "" }; d.checks = []; }
  free.feed = free.feed.map((f) => [f[0], f[1], f[2], "flat", "", f[5]]);
  const js = (plan, k) => `window.KARASU_PLAN=${JSON.stringify(plan)};window.KARASU=${JSON.stringify(k)};`;
  const info = { points: paid.points.filter((p) => p.hot).length, live: paid.points.filter((p) => p.hot).length, tickers: Object.keys(paid.tickers).length, sources: paid.sources.length, latest: null };
  const top = newest(paid.feed); if (top) info.latest = { when: top[0], text: top[2] };
  return { paid: js("paid", paid), free: js("free", free), info, K: paid };
}

export function createApp({ env = process.env, log = console.log, storeFile = path.join(root, "data", "store.json"), dataDir = path.join(root, "data"), feedOptions = {} } = {}) {
  const fleet = new Fleet();
  // The ship picture is kept on disk, so a restart puts every ship back where it was last heard instead of an empty map.
  const fleetFile = path.join(dataDir, "fleet.json");
  if (env.AISSTREAM_API_KEY) {
    try { if (fs.existsSync(fleetFile)) { const n = fleet.load(JSON.parse(fs.readFileSync(fleetFile, "utf8"))); if (n) log(`[ais] put back ${n} ships from before the restart, last heard ${new Date(fleet.lastAt).toISOString()}`); } }
    catch (e) { log("[ais] could not read the saved ships: " + e.message); }
  }
  let fleetSavedAt = fleet.lastAt, fleetSaving = false;
  const fleetDue = () => env.AISSTREAM_API_KEY && fleet.lastAt && fleet.lastAt !== fleetSavedAt;
  /** Written to a second file and renamed, so a crash mid-write cannot leave half a picture. */
  async function saveFleet() {
    if (fleetSaving || !fleetDue()) return false; fleetSaving = true; const at = fleet.lastAt;
    try { await fs.promises.writeFile(fleetFile + ".tmp", JSON.stringify(fleet.dump())); await fs.promises.rename(fleetFile + ".tmp", fleetFile); fleetSavedAt = at; return true; }
    catch (e) { log("[ais] could not save the ships: " + e.message); return false; } finally { fleetSaving = false; }
  }
  function saveFleetNow() { // for shutdown, where there is no time to wait
    if (!fleetDue()) return false;
    try { fs.writeFileSync(fleetFile + ".tmp", JSON.stringify(fleet.dump())); fs.renameSync(fleetFile + ".tmp", fleetFile); fleetSavedAt = fleet.lastAt; return true; } catch (e) { log("[ais] could not save the ships: " + e.message); return false; }
  }
  const fleetTimer = setInterval(saveFleet, feedOptions.fleetSaveEvery || 5 * 60_000); fleetTimer.unref();
  const ais = startAis(fleet, { key: env.AISSTREAM_API_KEY, url: env.AISSTREAM_URL || undefined, log, onDown: saveFleet, ...(feedOptions.ais || {}) });
  const stopAis = ais.stop; ais.stop = () => { clearInterval(fleetTimer); if (stopAis) stopAis(); };
  // What the map may show. Only real positions, ever:
  //   live  the feed is sending
  //   held  the feed dropped: every ship stays at the last position it sent, marked as last known with its time
  //   off   nothing recent enough, so no ships at all
  // A ship is forgotten 72 hours after its last position, so by default that is also how long a dropped feed is held.
  const holdSet = Number(env.SHIP_HOLD_MINUTES);
  const holdMs = (env.SHIP_HOLD_MINUTES !== undefined && env.SHIP_HOLD_MINUTES !== "" && Number.isFinite(holdSet) && holdSet >= 0 ? holdSet : 72 * 60) * 60_000;
  const shipView = (t = Date.now()) => (ais.live ? "live" : fleet.lastAt && t - fleet.lastAt <= holdMs ? "held" : "off");
  const shipStatus = () => ({ ...(ais.status ? ais.status() : { live: ais.live, reason: ais.reason }), view: shipView(), tracked: fleet.ships.size, messages: fleet.messages, lastAt: fleet.lastAt || null, holdMinutes: holdMs / 60_000 });
  const store = new Store(storeFile);
  // Accounts with these emails are the owner's: always on the paid plan. It grants the plan only, never the admin page.
  store.owners = new Set(String(env.OWNER_EMAILS || "").toLowerCase().split(/[\s,]+/).filter(Boolean));
  const feeds = startFeeds({ env, dataDir, log, ...feedOptions });
  const filings = startFilings({ env, dataDir, log, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn, gap: 0 } : {}) });
  if (feedOptions.auto !== false) filings.warm(); // the ticker list is fetched at start, so the first ticker page does not wait for it
  // Companies listed outside the US, from OpenFIGI, refreshed weekly. Free; LISTINGS_API_KEY only makes it faster.
  const listings = startListings({ env, dataDir, log, auto: feedOptions.auto !== false, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn, gapMs: 0 } : {}) });
  // Stock prices from FMP, asked for when a page shows a ticker and kept a minute. Off until PRICES_API_KEY is in .env.
  const stocks = startStocks({ env, log, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn } : {}) });
  // Cargo flights from adsb.lol, free with no key. ADSB_LOL_KEY only makes them refresh more often (see server/flights.mjs).
  const flights = startFlights({ env, log, auto: feedOptions.auto !== false, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn, firstGapMs: 0 } : {}) });
  // Ship registry details from VesselFinder, paid members only, looked up one ship at a time on request (see server/vessels.mjs).
  const vessels = startVessels({ env, dataDir, log, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn } : {}) });
  // Crown writes each desk's read from the figures the feeds hold, and approves it. Off until its three settings are in .env.
  const reader = startReader({ env, dataDir, log, feeds, auto: feedOptions.auto !== false, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn } : {}), ...(feedOptions.readerFirst ? { first: feedOptions.readerFirst } : {}) });
  // Stripe sells the paid plan and its webhook is the only thing that changes a plan. Off until its settings are in .env.
  const billing = startBilling({ env, store, log, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn } : {}) });
  // Mail for confirming an address and resetting a password. Off until its SMTP settings are in .env.
  const mail = startMail({ env, log, transport: feedOptions.mailTransport || null });
  const apis = JSON.parse(fs.readFileSync(path.join(appDir, "apis.json"), "utf8"));
  const data = loadTerminalData();
  // New map entries drafted from big moves in the feeds. Nothing shows until the owner approves it on the admin page.
  const drafts = startDrafts({ dataDir, feeds, env, log, auto: feedOptions.auto !== false });
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback"); // nginx sits in front on the same machine
  app.use((req, res, next) => { res.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "strict-origin-when-cross-origin" }); next(); });

  // Which layers are fed right now, for the public coverage table. Names only: no figures and nothing about accounts.
  app.get("/api/coverage", (req, res) => res.set("Cache-Control", "public, max-age=60").json({ live: liveFeedIds() }));
  // Up or not, for the server's own checks. The number of accounts is the owner's business and lives on the admin page only.
  app.get("/api/health", (req, res) => res.set("Cache-Control", "no-store").json({ ok: true, ships: { live: ais.live, view: shipView() } }));
  // The live numbers on the front page: ships tracked, feeds live, companies, data points and the newest entry. Nothing about accounts.
  const companyCount = (() => { try { return JSON.parse(fs.readFileSync(path.join(appDir, "companies.json"), "utf8")).rows.length; } catch { return 0; } })();
  const liveFeedIds = () => { const live = feeds.status().filter((f) => f.on && f.ok && (Array.isArray(f.readings) ? f.readings.length : f.readings)).map((f) => f.id); if (shipView() === "live") live.push("ships"); if (filings.status().tickers) live.push("sec"); return live; };
  app.get("/api/stats", (req, res) => res.set("Cache-Control", "public, max-age=60").json(publicStats({ info: { ...data.info, feedRows: data.K.feed }, ships: { view: shipView(), tracked: fleet.ships.size }, liveFeeds: liveFeedIds(), companies: companyCount, drafts: drafts ? drafts.rows() : [] })));
  // The weekly email and the watchlist alerts. Both off until DIGEST_ON=1 or WATCH_ALERTS_ON=1 is in .env.
  const digest = startDigest({ env, store, mail, rows: () => [...(drafts ? drafts.rows() : []), ...data.K.feed], points: () => data.K.points, fleet, stats: () => ({ ships: shipView() === "off" ? 0 : fleet.ships.size, feeds: liveFeedIds().length }), home: env.PUBLIC_URL || "", log, auto: feedOptions.auto !== false });
  const daily = startDaily({ env, store, points: () => data.K.points, home: env.PUBLIC_URL || "", log, auto: feedOptions.auto !== false, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn } : {}) });
  // #world-alerts: earthquakes, US weather warnings, ships stopped at the sea passages and new US sanctions, with the Karasu places and
  // tickers near each, posted to a Discord channel. Off until WORLD_ALERTS_ON=1 and WORLD_ALERTS_WEBHOOK_URL are in .env.
  const worldAlerts = startWorldAlerts({ env, store, feeds, fleet, passages: () => (shipView() === "live" ? traffic(fleet) : []), shipsLive: () => shipView() === "live", points: () => data.K.points, home: env.PUBLIC_URL || "", log, auto: feedOptions.auto !== false, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn } : {}) });
  const unsub = (req, res) => {
    const q = { ...req.query, ...(req.body && typeof req.body === "object" ? req.body : {}) }, u = digest.unsubscribe(String(q.u || ""), String(q.t || ""));
    const say = u ? "You will not get the weekly Karasu email any more. You can turn it back on from your account page." : "This link did not work. Sign in and turn the weekly email off from your account page.";
    res.status(u ? 200 : 400).set("Cache-Control", "no-store").type("html").send(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Weekly email · Karasu</title><body style="background:#000;color:#ECEAF4;font:16px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:90vh;margin:0;padding:20px"><main style="max-width:460px"><h1 style="font-size:22px">${u ? "Unsubscribed" : "Link not recognised"}</h1><p>${say}</p><p><a style="color:#FF3FA4" href="/account">Account page</a></p></main></body>`);
  };
  app.get("/api/digest/unsubscribe", unsub);
  app.post("/api/digest/unsubscribe", express.urlencoded({ extended: false, limit: "2kb" }), unsub); // the one-click unsubscribe some mail apps send
  // The open map at /see: data points with their facts (no reads) and a thinned, rounded picture of the ships. No account needed.
  const openPoints = publicPoints(data.K);
  app.get("/api/public/points", (req, res) => res.set("Cache-Control", "public, max-age=300").json(openPoints));
  let openShips = null, openShipsAt = 0;
  app.get("/api/public/ships", (req, res) => {
    const view = shipView(), now = Date.now();
    if (view === "off") return res.set("Cache-Control", "public, max-age=60").json({ live: false, ships: [], total: 0 });
    if (!openShips || now - openShipsAt > 60_000) { openShips = { live: view === "live", ...publicShips(fleet.ships.values(), { now: fleet.lastAt || now }) }; openShipsAt = now; }
    res.set("Cache-Control", "public, max-age=60").json(openShips);
  });
  // Stripe signs the exact bytes it sends, so this route takes the body raw and sits ahead of everything that parses JSON.
  app.post("/api/stripe/webhook", express.raw({ type: () => true, limit: "1mb" }), billing.webhook);
  // ---- copies of what cannot be rebuilt, and a word to the owner when something breaks ----
  const quiet = feedOptions.auto === false;
  const backups = startBackups({ env, dataDir, storeFile, store, log, auto: !quiet });
  // A file that is there while the server runs and gone after a clean stop. Finding it at start means the last run died.
  const runMark = path.join(dataDir, ".running"); let died = false;
  if (!quiet) { try { died = fs.existsSync(runMark); fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(runMark, new Date().toISOString()); } catch { /* a read-only folder is the disk check's business */ } }
  const cleanStop = () => { digest.stop(); drafts.stop(); daily.stop(); worldAlerts.stop(); flights.stop(); vessels.stop(); try { fs.unlinkSync(runMark); } catch { /* already gone */ } };
  const MINUTE = 60_000, cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
  const watch = () => {
    const items = [];
    for (const f of feeds.status()) if (f.on) items.push({ key: "feed:" + f.id, bad: f.ok === false, what: `The ${f.name} feed`, why: f.error, hold: 20 * MINUTE, then: "Karasu keeps showing its last good figures and tries again on its own." });
    const s = shipStatus();
    if (s.reason !== "no key") items.push({ key: "ships", bad: !s.live, since: s.downSince || undefined, what: "The ship feed", why: s.why ? cap(s.why) + "." : "", hold: 15 * MINUTE, then: "Ships stay on the map at their last known positions. Karasu keeps trying on its own." });
    const m = mail.status();
    if (m.on) items.push({ key: "mail", bad: Boolean(m.last && m.last.ok === false), what: "Mail", why: m.last && m.last.reason, then: "Confirmation and password reset emails are not going out." });
    const b = billing.status();
    if (b.on) { items.push({ key: "stripe-api", bad: Boolean(b.trouble.api), what: "Stripe checkout", why: b.trouble.api && b.trouble.api.text, hold: 10 * MINUTE }); items.push({ key: "stripe-hook", bad: Boolean(b.trouble.hook), what: "The Stripe webhook", why: b.trouble.hook && b.trouble.hook.text }); }
    const k = backups.status(); items.push({ key: "backup", bad: Boolean(k.error), what: "The daily backup", why: k.error && k.error.text, then: "Accounts are not being copied. Older copies are kept." });
    try { const d = fs.statfsSync(dataDir), free = d.bavail * d.bsize, all = d.blocks * d.bsize; items.push({ key: "disk", bad: free < 500 * 2 ** 20 || free < all * 0.05, what: "Free disk space on the server", why: `${Math.round(free / 2 ** 20)} MB free of ${(all / 2 ** 30).toFixed(1)} GB.`, hold: 10 * MINUTE, then: "When the disk fills, accounts can no longer be saved." }); } catch { /* not every system can say */ }
    return items;
  };
  const alerts = startAlerts({ env, log, site: env.PUBLIC_URL || "", auto: !quiet, watch, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn } : {}), ...(feedOptions.alerts || {}) });
  if (died && alerts.on) alerts.post(`**Karasu restarted after stopping without warning** (${(env.PUBLIC_URL || "Karasu").replace(/^https?:\/\//, "")})\nThe last run did not shut down cleanly: a crash, a kill or the machine going down. It is running again now. \`sudo journalctl -u karasu -n 80\` shows what happened.`).catch(() => {});

  app.use("/api/admin", adminRoutes({ store, env, dataDir, apis, fleet, ais, shipStatus, feeds, reader, mail, backups, alerts, listings, stocks, flights, vessels, drafts, digest, daily, worldAlerts, info: data.info, ...(feedOptions.runWait ? { runWait: feedOptions.runWait } : {}) }));
  app.use("/api", authRoutes({ store, env, dataDir, billing, mail, desks: data.K.desks }));

  // Everything below this line in /api needs an account.
  const signedIn = (req) => store.userFor(readCookie(req));
  app.use("/api", (req, res, next) => { req.user = signedIn(req); return req.user ? next() : res.status(401).json({ error: "Log in first." }); });

  // Upgrade, manage billing, and what this account's subscription looks like.
  app.use("/api/billing", billing.routes);

  // Ships inside a map view. bbox is west,south,east,north in degrees.
  // slim=1 sends each ship as one short row (the map asks this way and fetches a ship's full record when it is opened);
  // without it each ship is its full record. Past the limit the pick is spread over the view and over every kind of ship.
  const KINDS = ["Tanker", "Cargo", "Passenger", "Fishing", "Tug", "Other"];
  /** A ship that is on the US sanctions list, matched by its IMO number or its MMSI. Null when it is not, or when the list has not been read. */
  const listed = (s) => { const k = feeds.kept("ofac"); if (!k || !s) return null; const hit = (s.imo && k.imo && k.imo[s.imo]) || (k.mmsi && k.mmsi[s.id]); return hit ? { name: hit[0], program: hit[1], source: "US Treasury, Office of Foreign Assets Control: Specially Designated Nationals list", by: s.imo && k.imo && k.imo[s.imo] ? "IMO number" : "MMSI" } : null; };
  app.get("/api/ships", (req, res) => {
    const view = shipView();
    if (view === "off") return res.set("Cache-Control", "no-store").json({ live: false, reason: ais.reason === "no key" ? "live feed needs its key on the server" : ais.reason, lastAt: fleet.lastAt || null });
    const bbox = String(req.query.bbox || "").split(",").map(Number);
    const ok = bbox.length === 4 && bbox.every(Number.isFinite);
    const slim = req.query.slim === "1", names = req.query.names === "1";
    const limit = Math.min(slim ? 8000 : 3000, Math.max(1, Number(req.query.limit) || 1500));
    const types = req.query.types ? String(req.query.types).split(",").filter((t) => KINDS.includes(t)) : null;
    const r = fleet.query({ bbox: ok ? bbox : undefined, limit, types: types && types.length ? types : null, stopped: req.query.stopped === "1", only: req.query.listed === "1" ? (s) => Boolean(listed(s)) : null });
    const canList = Boolean(feeds.kept("ofac"));
    const at = fleet.lastAt, round = (v, p) => Math.round(v * p) / p;
    const row = (s) => { const a = [s.id, round(s.lon, 1e4), round(s.lat, 1e4), Math.max(0, KINDS.indexOf(s.type)), round(s.sog, 10), Math.round(s.hdg ?? s.cog ?? 0), Math.max(0, Math.round((at - s.ts) / 1000))]; if (names) a.push(s.name || ""); return a; };
    res.set("Cache-Control", "no-store").json({ live: view === "live", ...(view === "held" ? { held: true, reason: ais.reason, until: fleet.lastAt + holdMs } : {}), at, ...(fleet.gaps.length ? { gaps: fleet.gaps.slice(-40) } : {}), total: r.total, matched: r.matched, by: r.by, ...(canList ? { flagged: r.ships.filter(listed).map((s) => s.id) } : {}),
      ...(slim ? { kinds: KINDS, ships: r.ships.map(row) } : { ships: r.ships }) });
  });
  app.get("/api/ships/near", (req, res) => {
    const lat = Number(req.query.lat), lon = Number(req.query.lon), km = Math.min(500, Math.max(5, Number(req.query.km) || 80));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return res.status(400).json({ error: "lat and lon are required." });
    const view = shipView();
    if (view === "off") return res.set("Cache-Control", "no-store").json({ live: false, off: true });
    // While the feed is down, "stopped for" is measured to the last message, not to now: nobody saw what happened after it.
    res.set("Cache-Control", "no-store").json({ live: view === "live", ...(view === "held" ? { held: true } : {}), at: fleet.lastAt, ...fleet.near(lat, lon, km, view === "held" ? fleet.lastAt : Date.now()) });
  });
  // Ship traffic at ports, terminals and sea passages, counted from the fleet. Counting every place takes a moment, so one count
  // serves everyone for a minute. While the feed is down the counts are of the last positions, and say so; with none, no places.
  // The counts are remembered: every five minutes the feed is checked, and once it has been live for twenty a sample is taken for the hour.
  const tlog = trafficLog(dataDir); let liveRun = 0;
  const tTimer = setInterval(() => { liveRun = shipView() === "live" ? liveRun + 1 : 0; if (liveRun >= 4) tlog.take(fleet); }, 5 * 60_000); if (tTimer.unref) tTimer.unref();
  const stopAis2 = ais.stop; ais.stop = () => { clearInterval(tTimer); if (stopAis2) stopAis2(); };
  let trafficAt = 0, trafficIs = null;
  app.get("/api/traffic", (req, res) => {
    const view = shipView();
    if (view === "off") return res.set("Cache-Control", "no-store").json({ live: false, places: [] });
    const now = Date.now();
    if (!trafficIs || now - trafficAt > 60_000 || trafficIs.view !== view) { trafficIs = { view, at: fleet.lastAt, places: traffic(fleet, { now: view === "held" ? fleet.lastAt : now }).map((p) => ({ ...p, ...tlog.past(p.id, now) })) }; trafficAt = now; }
    res.set("Cache-Control", "no-store").json({ live: view === "live", ...(view === "held" ? { held: true } : {}), at: trafficIs.at, min: MIN_SHIPS, places: trafficIs.places });
  });
  // Finding a ship by its name, IMO number or MMSI, for the search box. With the ship view off there is nothing to find.
  app.get("/api/ships/find", (req, res) => {
    if (shipView() === "off") return res.set("Cache-Control", "no-store").json({ ships: [] });
    res.set("Cache-Control", "no-store").json({ ships: fleet.find(String(req.query.q || "").slice(0, 40), 6).map((s) => ({ id: s.id, name: s.name || "", type: s.type || "Other", ...(s.imo ? { imo: s.imo } : {}), ...(listed(s) ? { listed: true } : {}) })) });
  });
  app.get("/api/ships/:id", (req, res) => { const s = fleet.get(req.params.id), l = listed(s); return s ? res.json(l ? { ...s, listed: l } : s) : res.status(404).json({ error: "No ship with that MMSI is being tracked." }); });

  // The latest reading from every connected source. Facts only, so both plans get them. Futures prices come as two boards:
  // paid accounts are sent the live one, free accounts the delayed one.
  const paid = (req) => req.user.plan === "paid";
  // ---- 3 free reads a week ----
  // A free account may open the full read on 3 different data points a week (New York weeks, Monday to Sunday). Opening one again
  // that week costs nothing. The read is sent from here, so the free data the terminal loads still carries none.
  const FREE_READS = Math.max(0, Number(env.FREE_READS_PER_WEEK ?? 3) || 0);
  const fullRead = (id) => { const p = data.K.points.find((x) => x.id === id && x.hot); return p ? { id: p.id, read: p.read, readLabel: p.readLabel, tone: p.tone, weight: p.weight, horizon: p.horizon, checks: p.checks, tied: p.tied, corr: p.corr } : null; };
  app.get("/api/free-reads", (req, res) => {
    if (paid(req)) return res.set("Cache-Control", "private, no-store").json({ paid: true });
    const u = unlocks(req.user); res.set("Cache-Control", "private, no-store").json({ paid: false, limit: FREE_READS, left: Math.max(0, FREE_READS - u.ids.length), points: Object.fromEntries(u.ids.map((id) => [id, fullRead(id)]).filter((x) => x[1])) });
  });
  app.post("/api/free-reads/unlock", (req, res) => {
    const id = String((req.body && req.body.id) || "").slice(0, 60), point = fullRead(id);
    if (!point) return res.status(404).json({ error: "No data point with that id has a read." });
    const r = unlock(req.user, id, { limit: FREE_READS, paid: paid(req) });
    if (!r.ok) return res.status(403).json({ error: `You have opened your ${FREE_READS} free reads this week. More open on Monday, or every read is on the paid plan.`, left: 0 });
    if (r.changed) store.save();
    res.set("Cache-Control", "private, no-store").json({ ok: true, left: r.left, limit: FREE_READS, point });
  });
  app.get("/api/feeds", (req, res) => res.set("Cache-Control", "no-store").json({ sources: feeds.public({ paid: paid(req) }), extras: filings.status().tickers ? ["sec"] : [] }));
  // Company filings from the SEC for one ticker: material events, reports and insider trades. Public record, so both plans get them.
  const filingsOk = limiter(40, 60_000);
  app.get("/api/filings/:symbol", async (req, res) => {
    if (!filingsOk(req.user.id)) return res.status(429).json({ ok: false, error: "That is a lot of companies in a minute. Give it a moment." });
    const r = await filings.company(req.params.symbol);
    res.status(r.ok ? 200 : r.status || 502).set("Cache-Control", r.ok ? "private, max-age=600" : "no-store").json(r);
  });
  // Stock prices for the tickers a page is showing, up to 50 at a time. Both plans get the same price (see server/stocks.mjs).
  const stocksOk = limiter(30, 60_000);
  app.get("/api/stocks", async (req, res) => {
    if (!stocksOk(req.user.id)) return res.status(429).json({ ok: false, error: "Prices are asked for a lot this minute. They catch up in a moment." });
    const r = await stocks.quotes(String(req.query.symbols || "").split(","));
    res.set("Cache-Control", "no-store").json({ ...r, every: r.open ? 60 : 300 });
  });
  // Cargo flights for the map: every plane the server holds, a few hundred at most, so no box is needed. Facts, so both plans get them.
  app.get("/api/flights", (req, res) => res.set("Cache-Control", "no-store").json(flights.view()));
  // A ship's registry record (owner, design draught, deadweight). Paid members only, as VesselFinder's terms allow it for
  // customers but not the public. Without ?look=1 it answers only from what is already on disk, which costs nothing;
  // with it, a ship not yet on disk is asked for, which spends VesselFinder credits.
  const vesselsOk = limiter(20, 60_000);
  app.get("/api/ships/:id/registry", async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    if (!paid(req)) return res.status(403).json({ ok: false, error: "Ship registry details are part of the paid plan." });
    const s = fleet.get(req.params.id);
    if (!s) return res.status(404).json({ ok: false, error: "No ship with that MMSI is being tracked." });
    if (!s.imo) return res.json({ ok: false, noImo: true, error: "This ship has not sent an IMO number, so the registry cannot be searched for it." });
    const st = vessels.status();
    if (req.query.look !== "1") { const c = vessels.cached(s.imo); return res.json(c ? { ok: true, imo: s.imo, ...c } : { ok: true, imo: s.imo, looked: false, on: st.on, left: Math.max(0, st.perDay - st.usedToday) }); }
    if (!vesselsOk(req.user.id)) return res.status(429).json({ ok: false, error: "That is a lot of lookups in a minute. Give it a moment." });
    res.json({ imo: s.imo, ...(await vessels.lookup(s.imo)) });
  });
  // The history behind the readings: a year of weeks or days per figure, for the charts. Facts, so both plans get them.
  app.get("/api/series", (req, res) => res.set("Cache-Control", "private, max-age=300").json(feeds.series()));
  // The futures board alone, small enough to ask for every few seconds. `every` tells the page how many seconds to wait before asking again.
  app.get("/api/prices", (req, res) => { const source = feeds.public({ paid: paid(req), only: "korvus" })[0] || null; res.set("Cache-Control", "no-store").json({ source, every: !source ? 300 : source.tier === "live" ? 3 : 60 }); });

  // The desk reads Crown has written and approved. A read is a judgment, so only paid accounts are sent them. A free account is told which desks have one.
  app.get("/api/reads", (req, res) => res.set("Cache-Control", "no-store").json(reader.public({ paid: paid(req) })));

  // Which API keys are set. Reports names only, never values.
  app.get("/api/apis", (req, res) => {
    const set = {};
    for (const a of apis) set[a.id] = a.env ? a.env.split(",").map((s) => s.trim()).every((k) => Boolean(env[k])) : false;
    res.json({ set });
  });
  app.use("/api", (req, res) => res.status(404).json({ error: "Unknown API route." }));

  // The terminal and the account page are for signed-in people. Everyone else goes to the login page.
  const gate = (req, res, next) => { req.user = signedIn(req); return req.user ? next() : res.redirect(302, "/login?next=" + encodeURIComponent(req.originalUrl)); };
  // The base map style holds no data, so the open map at /see can use it without an account.
  app.get("/app/basemap.js", (req, res) => res.set("Cache-Control", "public, max-age=300").type("text/javascript").sendFile(path.join(appDir, "basemap.js")));
  app.use("/app", gate);
  // The free plan gets the facts. Reads, checks and ties are left out on the server, not hidden in the page.
  // Approved draft entries go on top of the map's feed. They are facts with no read, so free and paid accounts get the same rows.
  const draftJs = () => { const r = drafts.rows().filter((f) => data.K.layers[f[1]]); return r.length ? `\nwindow.KARASU.feed=${JSON.stringify(r).replace(/</g, "\\u003c")}.concat(window.KARASU.feed);` : ""; };
  app.get("/app/data.js", (req, res) => res.type("text/javascript").set("Cache-Control", "private, no-store").send((req.user.plan === "paid" ? data.paid : data.free) + draftJs()));
  // The company list the SEC collector wrote wins over the stand-in that ships with the code.
  app.get("/app/companies.json", (req, res, next) => { const f = path.join(dataDir, "companies.json"); return fs.existsSync(f) ? res.set("Cache-Control", "private, max-age=300").sendFile(f) : next(); });
  // Where each company on that list sits on the map: the city of its SEC business address (server/sites.mjs). The stand-in list's
  // sites ship as web/app/sites.json, which the static files serve when there is no SEC list.
  app.get("/app/sites.json", (req, res, next) => {
    const f = path.join(dataDir, "companies.json"); if (!fs.existsSync(f)) return next();
    try { res.set("Cache-Control", "private, max-age=300").json(siteView(f)); } catch (e) { console.error("sites:", e.message); next(); }
  });
  // Companies on exchanges outside the US, by country, for the country panel. 404 until the first weekly run has finished a market.
  app.get("/app/listings.json", (req, res) => { const v = listings.view(); return Object.keys(v.countries).length ? res.set("Cache-Control", "private, max-age=3600").json(v) : res.status(404).json({ error: "No listings yet." }); });
  // The terminal has an address for each view, company, future, desk and data point. The page is one file whichever address
  // asks for it. Its scripts and data stay under /app/, so the copy served here names them in full, and the old address moves on.
  let terminal = null;
  const page = () => (terminal = terminal || fs.readFileSync(path.join(appDir, "index.html"), "utf8")
    .replace(/(<(?:script|link)\b[^>]*?\b(?:src|href)=")(?![a-z]+:|\/|#)([^"]+\.(?:js|css)")/g, "$1/app/$2")
    .replace("<head>", '<head>\n<script>window.KARASU_ROUTES=true;window.KARASU_FILES="/app/"</script>'));
  app.get(["/map", "/map/:id", "/tickers", "/tickers/:sym", "/futures/:sym", "/desks", "/desks/:desk", "/sources", "/profile"], gate,
    (req, res) => res.type("html").set({ "Cache-Control": "private, no-cache", "X-Robots-Tag": "noindex" }).send(page()));
  app.get(["/app", "/app/", "/app/index.html"], (req, res) => res.redirect(302, "/map"));
  app.use("/app", express.static(appDir, { maxAge: "5m" }));
  app.get(["/account", "/account.html"], gate, (req, res) => res.set("Cache-Control", "private, no-store").sendFile(path.join(web, "account.html")));
  // The admin page is only a sign-in form until the owner token is given. Nothing on it is data.
  app.get(["/admin", "/admin.html"], (req, res) => res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }).sendFile(path.join(web, "admin.html")));

  // ---- search engines and link previews ----
  // The pages are built once and know nothing of the address they are served at, so the tags that need a full address
  // (canonical link, preview image) are added here from PUBLIC_URL. A legal page that still has a blank in it is kept
  // out of search results and out of the sitemap until the blank is filled.
  const origin = /^https?:\/\//.test(env.PUBLIC_URL || "") ? env.PUBLIC_URL.replace(/\/+$/, "") : "";
  const PUBLIC_PAGES = { "/": "index.html", "/see": "see.html", "/about": "about.html", "/changelog": "changelog.html", "/signup": "signup.html", "/login": "login.html", "/contact": "contact.html", "/terms": "terms.html", "/privacy": "privacy.html", "/disclosure": "disclosure.html" };
  const attr = (v) => String(v).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
  const shared = {};
  for (const [route, file] of Object.entries(PUBLIC_PAGES)) {
    let html; try { html = fs.readFileSync(path.join(web, file), "utf8"); } catch { continue; }
    const title = (/<title>([^<]*)<\/title>/.exec(html) || [])[1] || "Karasu", desc = (/<meta name="description" content="([^"]*)"/.exec(html) || [])[1] || "";
    const draft = /\[[A-Z][A-Z ,]{3,40}\]/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")); // a blank such as [EFFECTIVE DATE] is still in the page
    const tags = [draft ? '<meta name="robots" content="noindex">' : "", origin ? `<link rel="canonical" href="${origin}${route === "/" ? "/" : route}">` : "",
      '<meta property="og:type" content="website">', '<meta property="og:site_name" content="Karasu">', `<meta property="og:title" content="${attr(title)}">`, `<meta property="og:description" content="${attr(desc)}">`,
      origin ? `<meta property="og:url" content="${origin}${route === "/" ? "/" : route}">` : "", origin ? `<meta property="og:image" content="${origin}/img/og.jpg">` : "",
      origin ? '<meta property="og:image:width" content="1200">' : "", origin ? '<meta property="og:image:height" content="630">' : "", '<meta name="twitter:card" content="summary_large_image">'].filter(Boolean).join("\n");
    shared[route] = { html: html.replace("</title>", "</title>\n" + tags), draft };
  }
  app.get(Object.keys(shared).flatMap((r) => (r === "/" ? ["/", "/index.html"] : [r, r + ".html"])), (req, res) => {
    const page = shared[req.path === "/index.html" ? "/" : req.path.replace(/\.html$/, "")];
    res.set("Cache-Control", "public, max-age=300").type("html").send(page.html);
  });
  // ---- a public page for every listed company ----
  // Built on request from the company list and the map's facts, in the site's own frame. Only companies with something on the map,
  // or results in the terminal, are offered to search engines; the rest are open to people but marked noindex, so thin pages stay out.
  let firms = null, firmsAt = 0;
  const firmList = () => {
    if (firms && Date.now() - firmsAt < 3600_000) return firms;
    for (const f of [path.join(dataDir, "companies.json"), path.join(appDir, "companies.json")]) { try { firms = companyIndex(JSON.parse(fs.readFileSync(f, "utf8"))); firmsAt = Date.now(); return firms; } catch {} }
    return (firms = new Map());
  };
  const indexable = (c) => pointsFor(data.K, c.sym).length > 0 || Boolean(data.K.tickers[c.sym]);
  let shell = null;
  const frame = (title, desc, body, { route, noindex = false } = {}) => {
    shell = shell || (() => { try { return fs.readFileSync(path.join(web, "_shell.html"), "utf8"); } catch { return "<!doctype html><title>Karasu</title><!--KARASU_BODY-->"; } })();
    const tags = [noindex ? '<meta name="robots" content="noindex">' : "", origin ? `<link rel="canonical" href="${origin}${route}">` : "", '<meta property="og:type" content="website">', '<meta property="og:site_name" content="Karasu">', `<meta property="og:title" content="${attr(title)}">`, `<meta property="og:description" content="${attr(desc)}">`, origin ? `<meta property="og:url" content="${origin}${route}">` : "", origin ? `<meta property="og:image" content="${origin}/img/og.jpg">` : "", '<meta name="twitter:card" content="summary_large_image">'].filter(Boolean).join("\n");
    return shell.replace(/<title>[^<]*<\/title>/, () => `<title>${attr(title)}</title>\n${tags}`).replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${attr(desc)}">`).replace("<!--KARASU_BODY-->", () => body);
  };
  app.get(["/_shell", "/_shell.html"], (req, res) => res.status(404).sendFile(path.join(web, "404.html")));
  app.get("/company/:sym", (req, res, next) => {
    const sym = String(req.params.sym || "").toUpperCase(), all = firmList(), c = all.get(sym);
    if (!c) return next();
    if (req.params.sym !== sym) return res.redirect(301, "/company/" + encodeURIComponent(sym));
    res.set("Cache-Control", "public, max-age=600").type("html").send(frame(companyTitle(c), companyDesc(c, data.K), companyBody(c, data.K, { peers: peersOf(c, all) }), { route: "/company/" + encodeURIComponent(sym), noindex: !indexable(c) }));
  });
  app.get(["/companies", "/companies/:letter"], (req, res, next) => {
    const letter = req.params.letter ? letterOf(req.params.letter) : ""; if (letter === null) return next();
    const route = req.params.letter ? "/companies/" + req.params.letter : "/companies";
    res.set("Cache-Control", "public, max-age=3600").type("html").send(frame(letter ? `Companies starting with ${letter} · Karasu` : "Every US-listed company on Karasu", "Every US-listed company on Karasu, each with its own page: the facts and the real-world data points tied to it.", directoryBody(firmList(), letter), { route }));
  });
  app.get("/robots.txt", (req, res) => res.type("text/plain").set("Cache-Control", "public, max-age=3600").send(
    ["User-agent: *", "Allow: /", "Disallow: /app/", "Disallow: /map", "Disallow: /tickers", "Disallow: /futures", "Disallow: /desks", "Disallow: /sources", "Disallow: /profile", "Disallow: /api/", "Disallow: /admin", "Disallow: /account", "Disallow: /forgot", "Disallow: /reset", "Disallow: /_shell", ...(origin ? ["", `Sitemap: ${origin}/sitemap.xml`] : [])].join("\n") + "\n"));
  app.get("/sitemap.xml", (req, res) => {
    if (!origin) return res.status(404).type("text/plain").send("Set PUBLIC_URL to publish a sitemap.");
    const pages = Object.keys(shared).filter((r) => !shared[r].draft && r !== "/login").map((r) => (r === "/" ? "/" : r));
    const cos = [...firmList().values()].filter(indexable).map((c) => "/company/" + encodeURIComponent(c.sym));
    const urls = [...pages, "/companies", ...cos].map((r) => `  <url><loc>${origin}${r}</loc></url>`).join("\n");
    res.type("application/xml").set("Cache-Control", "public, max-age=3600").send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
  });
  app.get(["/forgot", "/reset", "/forgot.html", "/reset.html"], (req, res, next) => { res.set("X-Robots-Tag", "noindex"); next(); });

  app.use(express.static(web, { maxAge: "5m", extensions: ["html"] }));
  app.use((req, res) => res.status(404).sendFile(path.join(web, "404.html"), (e) => { if (e) res.type("text/plain").send("Not found"); }));
  return { app, digest, daily, worldAlerts, fleet, ais, store, feeds, tlog, filings, listings, stocks, flights, vessels, reader, billing, mail, backups, alerts, saveFleet, saveFleetNow, cleanStop };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3010);
  const { app, ais, store, saveFleetNow, cleanStop } = createApp();
  app.listen(port, "127.0.0.1", () => console.log(`[karasu] listening on 127.0.0.1:${port}. Ships: ${ais.reason}.`));
  for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { store.flush(); saveFleetNow(); cleanStop(); process.exit(0); });
}
