// Karasu server: the public site, accounts, the gated terminal and the live data behind it.
import express from "express";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { Fleet } from "./fleet.mjs";
import { startAis } from "./ais.mjs";
import { Store } from "./store.mjs";
import { authRoutes, readCookie, limiter } from "./auth.mjs";
import { adminRoutes } from "./admin.mjs";
import { startFeeds } from "./feeds.mjs";
import { startFilings } from "./filings.mjs";
import { startReader } from "./reader.mjs";
import { startBilling } from "./billing.mjs";
import { startMail } from "./mail.mjs";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const web = path.join(root, "web"), appDir = path.join(web, "app");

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
  const info = { points: paid.points.length, live: paid.points.filter((p) => p.hot).length, tickers: Object.keys(paid.tickers).length, sources: paid.sources.length, latest: paid.feed[0] ? { when: paid.feed[0][0], text: paid.feed[0][2] } : null };
  return { paid: js("paid", paid), free: js("free", free), info };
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
  // Crown writes each desk's read from the figures the feeds hold, and approves it. Off until its three settings are in .env.
  const reader = startReader({ env, dataDir, log, feeds, auto: feedOptions.auto !== false, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn } : {}), ...(feedOptions.readerFirst ? { first: feedOptions.readerFirst } : {}) });
  // Stripe sells the paid plan and its webhook is the only thing that changes a plan. Off until its settings are in .env.
  const billing = startBilling({ env, store, log, ...(feedOptions.fetchFn ? { fetchFn: feedOptions.fetchFn } : {}) });
  // Mail for confirming an address and resetting a password. Off until its SMTP settings are in .env.
  const mail = startMail({ env, log, transport: feedOptions.mailTransport || null });
  const apis = JSON.parse(fs.readFileSync(path.join(appDir, "apis.json"), "utf8"));
  const data = loadTerminalData();
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", "loopback"); // nginx sits in front on the same machine
  app.use((req, res, next) => { res.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "strict-origin-when-cross-origin" }); next(); });

  app.get("/api/health", (req, res) => res.json({ ok: true, accounts: Object.keys(store.data.users).length, ships: { live: ais.live, view: shipView(), reason: ais.reason, tracked: fleet.ships.size, messages: fleet.messages } }));
  // Stripe signs the exact bytes it sends, so this route takes the body raw and sits ahead of everything that parses JSON.
  app.post("/api/stripe/webhook", express.raw({ type: () => true, limit: "1mb" }), billing.webhook);
  app.use("/api/admin", adminRoutes({ store, env, dataDir, apis, fleet, ais, shipStatus, feeds, reader, mail, info: data.info, ...(feedOptions.runWait ? { runWait: feedOptions.runWait } : {}) }));
  app.use("/api", authRoutes({ store, env, dataDir, billing, mail }));

  // Everything below this line in /api needs an account.
  const signedIn = (req) => store.userFor(readCookie(req));
  app.use("/api", (req, res, next) => { req.user = signedIn(req); return req.user ? next() : res.status(401).json({ error: "Log in first." }); });

  // Upgrade, manage billing, and what this account's subscription looks like.
  app.use("/api/billing", billing.routes);

  // Ships inside a map view. bbox is west,south,east,north in degrees.
  app.get("/api/ships", (req, res) => {
    const view = shipView();
    if (view === "off") return res.set("Cache-Control", "no-store").json({ live: false, reason: ais.reason === "no key" ? "live feed needs its key on the server" : ais.reason, lastAt: fleet.lastAt || null });
    const bbox = String(req.query.bbox || "").split(",").map(Number);
    const ok = bbox.length === 4 && bbox.every(Number.isFinite);
    const limit = Math.min(3000, Math.max(1, Number(req.query.limit) || 1500));
    const types = req.query.types ? String(req.query.types).split(",") : null;
    const r = fleet.query({ bbox: ok ? bbox : undefined, limit, types });
    res.set("Cache-Control", "no-store").json({ live: view === "live", ...(view === "held" ? { held: true, reason: ais.reason, until: fleet.lastAt + holdMs } : {}), at: fleet.lastAt, ...(fleet.gaps.length ? { gaps: fleet.gaps.slice(-40) } : {}), total: r.total, matched: r.matched, ships: r.ships });
  });
  app.get("/api/ships/near", (req, res) => {
    const lat = Number(req.query.lat), lon = Number(req.query.lon), km = Math.min(500, Math.max(5, Number(req.query.km) || 80));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return res.status(400).json({ error: "lat and lon are required." });
    const view = shipView();
    if (view === "off") return res.set("Cache-Control", "no-store").json({ live: false, off: true });
    // While the feed is down, "stopped for" is measured to the last message, not to now: nobody saw what happened after it.
    res.set("Cache-Control", "no-store").json({ live: view === "live", ...(view === "held" ? { held: true } : {}), at: fleet.lastAt, ...fleet.near(lat, lon, km, view === "held" ? fleet.lastAt : Date.now()) });
  });
  app.get("/api/ships/:id", (req, res) => { const s = fleet.get(req.params.id); return s ? res.json(s) : res.status(404).json({ error: "No ship with that MMSI is being tracked." }); });

  // The latest reading from every connected source. Facts only, so both plans get them. Futures prices come as two boards:
  // paid accounts are sent the live one, free accounts the delayed one.
  const paid = (req) => req.user.plan === "paid";
  app.get("/api/feeds", (req, res) => res.set("Cache-Control", "no-store").json({ sources: feeds.public({ paid: paid(req) }), extras: filings.status().tickers ? ["sec"] : [] }));
  // Company filings from the SEC for one ticker: material events, reports and insider trades. Public record, so both plans get them.
  const filingsOk = limiter(40, 60_000);
  app.get("/api/filings/:symbol", async (req, res) => {
    if (!filingsOk(req.user.id)) return res.status(429).json({ ok: false, error: "That is a lot of companies in a minute. Give it a moment." });
    const r = await filings.company(req.params.symbol);
    res.status(r.ok ? 200 : r.status || 502).set("Cache-Control", r.ok ? "private, max-age=600" : "no-store").json(r);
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
  app.use("/app", gate);
  // The free plan gets the facts. Reads, checks and ties are left out on the server, not hidden in the page.
  app.get("/app/data.js", (req, res) => res.type("text/javascript").set("Cache-Control", "private, no-store").send(req.user.plan === "paid" ? data.paid : data.free));
  // The company list the SEC collector wrote wins over the stand-in that ships with the code.
  app.get("/app/companies.json", (req, res, next) => { const f = path.join(dataDir, "companies.json"); return fs.existsSync(f) ? res.set("Cache-Control", "private, max-age=300").sendFile(f) : next(); });
  app.use("/app", express.static(appDir, { maxAge: "5m" }));
  app.get(["/account", "/account.html"], gate, (req, res) => res.set("Cache-Control", "private, no-store").sendFile(path.join(web, "account.html")));
  // The admin page is only a sign-in form until the owner token is given. Nothing on it is data.
  app.get(["/admin", "/admin.html"], (req, res) => res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }).sendFile(path.join(web, "admin.html")));

  app.use(express.static(web, { maxAge: "5m", extensions: ["html"] }));
  app.use((req, res) => res.status(404).sendFile(path.join(web, "404.html"), (e) => { if (e) res.type("text/plain").send("Not found"); }));
  return { app, fleet, ais, store, feeds, filings, reader, billing, mail, saveFleet, saveFleetNow };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3010);
  const { app, ais, store, saveFleetNow } = createApp();
  app.listen(port, "127.0.0.1", () => console.log(`[karasu] listening on 127.0.0.1:${port}. Ships: ${ais.reason}.`));
  for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { store.flush(); saveFleetNow(); process.exit(0); });
}
