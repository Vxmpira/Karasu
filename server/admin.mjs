// The owner's side of Karasu: who has an account, what plan they are on, what people wrote in, and whether the feeds and keys are in place.
// Sign-in is the ADMIN_TOKEN from .env. It is exchanged for a short session cookie so the token itself is typed once and never stored in the page.
import express from "express";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { limiter, guardWrites } from "./auth.mjs";

const COOKIE = "karasu_admin", HOURS = 12, MIN_TOKEN = 16;
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const readCookie = (req) => { const m = /(?:^|;\s*)karasu_admin=([0-9a-f]{64})/.exec(req.headers.cookie || ""); return m ? m[1] : null; };

export function adminRoutes({ store, env, dataDir, apis, fleet, ais, shipStatus = () => ({ live: ais.live, reason: ais.reason, tracked: fleet.ships.size, messages: fleet.messages, lastAt: fleet.lastAt || null }), feeds, drafts = null, digest = null, daily = null, worldAlerts = null, reader, mail, backups = null, alerts = null, listings = null, stocks = null, flights = null, vessels = null, info, started = Date.now(), runWait = 8000 }) {
  const r = express.Router(), sessions = new Map(), tryOk = limiter(8, 15 * 60_000);
  const token = String(env.ADMIN_TOKEN || ""), enabled = token.length >= MIN_TOKEN;
  const setCookie = (req, res, value, seconds) => res.append("Set-Cookie", `${COOKIE}=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${seconds}${req.secure ? "; Secure" : ""}`);
  const live = (req) => { const c = readCookie(req); if (!c) return false; const k = sha(c).toString("hex"), exp = sessions.get(k); if (!exp) return false; if (Date.now() > exp) { sessions.delete(k); return false; } return true; };
  // The plan script on the server sends the token in a header instead of signing in.
  const header = (req) => enabled && typeof req.headers["x-admin-token"] === "string" && same(req.headers["x-admin-token"], token);
  const need = (req, res, next) => (live(req) || header(req) ? next() : res.status(401).json({ error: "Sign in as the owner first." }));

  r.use(express.json({ limit: "20kb" }));
  r.use(guardWrites);
  r.use((req, res, next) => { res.set({ "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }); next(); });

  r.get("/session", (req, res) => res.json({ enabled, signedIn: live(req) }));
  r.post("/login", (req, res) => {
    if (!enabled) return res.status(503).json({ error: `The admin page is off. Set ADMIN_TOKEN (at least ${MIN_TOKEN} characters) in .env on the server and restart.` });
    if (!tryOk(req.ip)) return res.status(429).json({ error: "Too many attempts. Wait fifteen minutes and try again." });
    if (!same(String(req.body.token ?? ""), token)) return res.status(401).json({ error: "That token is not right." });
    const value = crypto.randomBytes(32).toString("hex"); sessions.set(sha(value).toString("hex"), Date.now() + HOURS * 3_600_000);
    for (const [k, exp] of sessions) if (Date.now() > exp) sessions.delete(k);
    setCookie(req, res, value, HOURS * 3600); res.json({ ok: true, hours: HOURS });
  });
  r.post("/logout", (req, res) => { const c = readCookie(req); if (c) sessions.delete(sha(c).toString("hex")); setCookie(req, res, "0".repeat(64), 0); res.json({ ok: true }); });

  const users = () => Object.values(store.data.users);
  const sessionCount = (uid) => Object.values(store.data.sessions).filter((s) => s.uid === uid).length;
  const row = (u) => ({ id: u.id, email: u.email, name: u.name, plan: u.plan, owner: Boolean(store.owners && store.owners.has(u.email)), created: u.created, seen: u.seen || null, sessions: sessionCount(u.id),
    watching: (u.watch?.tickers?.length || 0) + (u.watch?.points?.length || 0) + (u.watch?.ships?.length || 0) });
  function messages() {
    const file = path.join(dataDir, "contact.jsonl"); if (!fs.existsSync(file)) return [];
    const handled = store.data.handled || {};
    return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean)
      .map((m) => { const id = crypto.createHash("sha256").update(m.at + "|" + m.email).digest("hex").slice(0, 16); return { id, ...m, handled: handled[id] || null }; }).reverse();
  }
  function top(kind, n = 6) { const c = {}; for (const u of users()) for (const v of u.watch?.[kind] || []) c[v] = (c[v] || 0) + 1; return Object.entries(c).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n); }
  const keyRows = () => apis.filter((a) => a.env).map((a) => ({ id: a.id, name: a.name, feeds: a.feeds, env: a.env, status: a.status, signup: a.signup || "", set: a.env.split(",").map((s) => s.trim()).every((k) => Boolean(env[k])) }));

  // ---- drafted map entries: approve (with the owner's own wording if given), reject, or take an approved one back down ----
  r.get("/drafts", need, (req, res) => res.json(drafts ? drafts.list() : { pending: [], approved: [], off: true }));
  r.post("/drafts/scan", need, (req, res) => res.json({ added: drafts ? drafts.scan() : 0 }));
  r.post("/drafts/:key", need, (req, res) => {
    if (!drafts) return res.status(503).json({ error: "Drafts are not running." });
    const key = String(req.params.key).slice(0, 20), act = req.body.action;
    if (act === "approve") { const e = drafts.approve(key, typeof req.body.text === "string" ? req.body.text : ""); return e ? res.json({ ok: true, entry: e }) : res.status(404).json({ error: "No draft with that key is waiting." }); }
    if (act === "reject") return drafts.reject(key) ? res.json({ ok: true }) : res.status(404).json({ error: "No draft with that key is waiting." });
    if (act === "remove") return drafts.remove(key) ? res.json({ ok: true }) : res.status(404).json({ error: "No approved entry with that key." });
    res.status(400).json({ error: "Say approve, reject or remove." });
  });
  // ---- the weekly email: where it stands, and a way to send this week's now (once a week, like the schedule) ----
  r.get("/digest", need, (req, res) => res.json(digest ? digest.status() : { off: true }));
  r.post("/digest/send", need, async (req, res) => { if (!digest) return res.status(503).json({ error: "The weekly email is not set up." }); res.json(await digest.sendDigest({ force: req.body.force === true })); });
  r.get("/daily", need, (req, res) => res.json(daily ? { ...daily.status(), preview: daily.preview() } : { off: true }));
  r.post("/daily/post", need, async (req, res) => { if (!daily || !daily.on) return res.status(503).json({ error: "The daily post is off. It needs DAILY_POST_ON=1 and DAILY_WEBHOOK_URL in .env." }); res.json(await daily.post({ force: req.body.force === true })); });
  r.get("/world-alerts", need, (req, res) => res.json(worldAlerts ? { ...worldAlerts.status(), preview: worldAlerts.preview() } : { off: true }));
  r.post("/world-alerts/post", need, async (req, res) => { if (!worldAlerts || !worldAlerts.on) return res.status(503).json({ error: "World alerts are off. They need WORLD_ALERTS_ON=1 and WORLD_ALERTS_WEBHOOK_URL in .env." }); res.json(await worldAlerts.post({ force: req.body.force === true })); });

  r.get("/overview", need, (req, res) => {
    const all = users(), now = Date.now(), week = 7 * 86_400_000, msgs = messages(), keys = keyRows();
    res.json({
      accounts: { total: all.length, paid: all.filter((u) => u.plan === "paid").length, free: all.filter((u) => u.plan !== "paid").length, new7: all.filter((u) => now - u.created < week).length, seen7: all.filter((u) => u.seen && now - u.seen < week).length },
      messages: { total: msgs.length, open: msgs.filter((m) => !m.handled).length },
      watching: { tickers: top("tickers"), points: top("points"), ships: top("ships") },
      ships: shipStatus(),
      keys: { set: keys.filter((k) => k.set).length, total: keys.length },
      pricing: { PRICE_MONTHLY: Boolean(env.PRICE_MONTHLY), PRICE_YEARLY: Boolean(env.PRICE_YEARLY), CHECKOUT_LINK_MONTHLY: Boolean(env.CHECKOUT_LINK_MONTHLY), CHECKOUT_LINK_YEARLY: Boolean(env.CHECKOUT_LINK_YEARLY), STRIPE_PRICE_FOUNDING: Boolean(env.STRIPE_PRICE_FOUNDING), PRICE_FOUNDING: Boolean(env.PRICE_FOUNDING), BUNDLE_PRICE: Boolean(env.BUNDLE_PRICE), BUNDLE_URL: Boolean(env.BUNDLE_URL) }, daily: { DAILY_POST_ON: env.DAILY_POST_ON === "1", DAILY_WEBHOOK_URL: Boolean(env.DAILY_WEBHOOK_URL) },
      data: info,
      server: { started, uptime: Math.round((now - started) / 1000), node: process.version, memoryMb: Math.round(process.memoryUsage().rss / 1_048_576) }
    });
  });
  r.get("/users", need, (req, res) => res.json({ users: users().map(row).sort((a, b) => b.created - a.created) }));
  r.post("/users/:id/plan", need, (req, res) => {
    const u = store.data.users[req.params.id], plan = req.body.plan;
    if (!u) return res.status(404).json({ error: "No account with that id." });
    if (plan !== "free" && plan !== "paid") return res.status(400).json({ error: "Plan must be free or paid." });
    if (plan === "free" && store.owners && store.owners.has(u.email)) return res.status(400).json({ error: "This is an owner account, so it stays on the paid plan. Take its email out of OWNER_EMAILS to change that." });
    u.plan = plan; store.save(); res.json({ user: row(u) });
  });
  r.post("/users/:id/signout", need, (req, res) => {
    const u = store.data.users[req.params.id]; if (!u) return res.status(404).json({ error: "No account with that id." });
    store.closeOthers(u.id, null); res.json({ user: row(u) });
  });
  // Kept for scripts/set-plan.mjs, which names the account by email.
  r.post("/plan", need, (req, res) => {
    const u = store.byEmail(req.body.email), plan = req.body.plan;
    if (!u) return res.status(404).json({ error: "No account with that email." });
    if (plan !== "free" && plan !== "paid") return res.status(400).json({ error: "Plan must be free or paid." });
    u.plan = plan; store.save(); res.json({ user: { email: u.email, name: u.name, plan: u.plan, created: u.created } });
  });
  r.get("/messages", need, (req, res) => res.json({ messages: messages().slice(0, 300) }));
  r.post("/messages/:id", need, (req, res) => {
    if (!messages().some((m) => m.id === req.params.id)) return res.status(404).json({ error: "No message with that id." });
    store.data.handled = store.data.handled || {};
    if (req.body.handled) store.data.handled[req.params.id] = new Date().toISOString(); else delete store.data.handled[req.params.id];
    store.save(); res.json({ ok: true, handled: store.data.handled[req.params.id] || null });
  });
  r.get("/keys", need, (req, res) => res.json({ keys: keyRows(), ships: shipStatus(), feeds: feeds ? feeds.status() : [], reader: reader ? reader.status() : null, mail: mail ? mail.status() : null, backups: backups ? backups.status() : null, alerts: alerts ? alerts.status() : null, listings: listings ? listings.status() : null, stocks: stocks ? stocks.status() : null, flights: flights ? flights.status() : null, vessels: vessels ? vessels.status() : null, owners: store.owners ? store.owners.size : 0 }));
  // Runs one feed now, so a new key can be checked without waiting for its timer. A source can take minutes to answer, which is longer
  // than the web server in front will hold a request open, so this waits a few seconds and then answers that the run is still going.
  r.post("/feeds/:id/run", need, async (req, res) => {
    const gone = () => res.status(404).json({ error: "No feed with that name." });
    if (!feeds) return gone();
    const job = Promise.resolve(feeds.run(req.params.id)).catch(() => null), late = Symbol("late");
    const out = await Promise.race([job, new Promise((ok) => setTimeout(ok, runWait, late))]);
    if (out === late) { const row = feeds.status().find((f) => f.id === req.params.id); return row ? res.json({ feed: row, started: true }) : gone(); }
    return out ? res.json({ feed: out }) : gone();
  });
  // Copies of the accounts and messages, and the alert channel.
  r.post("/backup", need, (req, res) => { if (!backups) return res.status(404).json({ error: "Backups are not set up." }); const out = backups.run({ force: true }); return out.ok ? res.json({ made: out.made, backups: backups.status() }) : res.status(500).json({ error: "The backup failed: " + out.error }); });
  r.post("/alerts/test", need, async (req, res) => {
    if (!alerts || !alerts.on) return res.status(400).json({ error: "Alerts are off. " + (alerts && alerts.missing ? (alerts.missing === "ALERT_WEBHOOK_URL" ? "Add ALERT_WEBHOOK_URL to .env on the server." : alerts.missing + ".") : "") });
    const out = await alerts.post("**Test from the Karasu admin page.** Alerts are wired to this channel. Failures and recoveries will show up here.");
    return out.ok ? res.json({ ok: true, alerts: alerts.status() }) : res.status(502).json({ error: "Discord did not take the message: " + out.reason });
  });
  // The reader. Write now starts one desk and answers at once, because a model can take minutes: the page asks again for the result.
  r.post("/reader/:desk/run", need, (req, res) => {
    const st = reader ? reader.status() : null, known = st && st.desks.some((d) => d.id === req.params.desk);
    if (!known) return res.status(404).json({ error: "No desk with that name." });
    if (!st.on) return res.status(400).json({ error: `The reader is off. Missing in .env: ${st.missing.join(", ")}.` });
    reader.run(req.params.desk).catch(() => {}); res.json({ started: true, reader: reader.status() });
  });
  r.post("/reader/:desk/pull", need, (req, res) => { const out = reader ? reader.pull(req.params.desk) : null; return out ? res.json({ desk: out, reader: reader.status() }) : res.status(404).json({ error: "No desk with that name." }); });
  return r;
}
