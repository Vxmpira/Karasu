// Sign up, log in, the account itself, the watchlist and the contact form.
import { DESK_CHOICES, seedWatch } from "./growth.mjs";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { checkPassword, hashPassword } from "./store.mjs";
/** The Korvus and Karasu bundle line for the pricing card, from BUNDLE_PRICE and BUNDLE_URL. Off unless both are set and the address is https. */
export const bundleOf = (env) => { const price = String(env.BUNDLE_PRICE || "").trim(), url = String(env.BUNDLE_URL || "").trim(); return price && /^https:\/\/[^\s"<>]+$/.test(url) ? { price, url } : null; };

const COOKIE = "karasu_sid";
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const clean = (v, n) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const baseUser = (u) => ({ email: u.email, name: u.name, plan: u.plan, created: u.created });

export function readCookie(req) { const m = /(?:^|;\s*)karasu_sid=([0-9a-f]{64})/.exec(req.headers.cookie || ""); return m ? m[1] : null; }
function setCookie(req, res, token, ms) { res.append("Set-Cookie", `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.round(ms / 1000)}${req.secure ? "; Secure" : ""}`); }

/** Small in-memory limiter: at most `max` hits per `windowMs` for each key. */
export function limiter(max, windowMs) {
  const hits = new Map();
  return (key) => { const now = Date.now(), h = hits.get(key); if (!h || now > h.reset) { hits.set(key, { n: 1, reset: now + windowMs }); return true; } return ++h.n <= max; };
}

/** Writes must come from our own pages: same origin, and JSON so a plain cross-site form cannot post. */
export function guardWrites(req, res, next) {
  if (req.method === "GET" || req.method === "HEAD") return next();
  const origin = req.headers.origin;
  let host = null; try { host = origin ? new URL(origin).host : null; } catch { host = "invalid"; }
  if (origin && host !== req.headers.host) return res.status(403).json({ error: "This request came from another site." });
  if (!req.is("application/json")) return res.status(415).json({ error: "Send JSON." });
  next();
}

export function authRoutes({ store, env, dataDir, billing, mail, desks = {} }) {
  const r = express.Router();
  const loginOk = limiter(10, 10 * 60_000), signupOk = limiter(6, 60 * 60_000), contactOk = limiter(5, 60 * 60_000);
  const forgotIp = limiter(8, 60 * 60_000), forgotWho = limiter(3, 60 * 60_000), resendOk = limiter(3, 60 * 60_000), resetOk = limiter(10, 60 * 60_000);
  // Mailed links. Each carries a random token. Only its hash is kept, so a copy of the store cannot be used to take over an account.
  const HOUR = 3_600_000, hashOf = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");
  const home = (req) => String(env.PUBLIC_URL || "").trim().replace(/\/+$/, "") || `https://${req.get("host")}`;
  const mint = (u, kind, ms) => { const token = crypto.randomBytes(32).toString("hex"); u[kind] = { hash: hashOf(token), exp: Date.now() + ms }; store.save(); return token; };
  const holder = (kind, token) => { if (!/^[0-9a-f]{64}$/.test(String(token || ""))) return null; const h = hashOf(token); return Object.values(store.data.users).find((u) => u[kind] && u[kind].hash === h && u[kind].exp > Date.now()) || null; };
  const hello = (u) => (u.name ? `Hello ${u.name},` : "Hello,");
  const sendVerify = (u, req) => (mail && mail.on ? mail.send({ to: u.email, subject: "Confirm your email for Karasu", text: `${hello(u)}\n\nConfirm this email address for your Karasu account:\n${home(req)}/api/auth/verify?token=${mint(u, "verify", 48 * HOUR)}\n\nThe link works for 48 hours. If you did not create a Karasu account, ignore this message and nothing happens.\n\nKarasu, by BlackCrown\n${home(req)}\n` }) : Promise.resolve({ ok: false, reason: "off" }));
  r.use(express.json({ limit: "20kb" }));
  r.use(guardWrites);
  r.use((req, res, next) => { req.token = readCookie(req); req.user = store.userFor(req.token); next(); });
  const isOwner = (u) => Boolean(store.owners && store.owners.has(u.email));
  const publicUser = (u) => { if (isOwner(u) && u.plan !== "paid") { u.plan = "paid"; store.save(); } return { ...baseUser(u), ...(u.desk ? { desk: u.desk } : {}), verified: Boolean(u.verified), digest: u.digest === undefined ? env.DIGEST_DEFAULT !== "0" : Boolean(u.digest), alerts: u.alerts !== false, ...(isOwner(u) ? { owner: true } : {}) }; };
  const need = (req, res, next) => (req.user ? next() : res.status(401).json({ error: "Log in first." }));

  r.post("/auth/signup", async (req, res) => {
    if (!signupOk(req.ip)) return res.status(429).json({ error: "Too many sign-ups from this connection. Try again in an hour." });
    const email = clean(req.body.email, 256).toLowerCase(), name = clean(req.body.name, 80), password = String(req.body.password ?? "");
    if (!EMAIL.test(email)) return res.status(400).json({ error: "Enter a valid email address.", field: "email" });
    if (password.length < 10) return res.status(400).json({ error: "Use a password of at least 10 characters.", field: "password" });
    if (password.length > 200) return res.status(400).json({ error: "That password is too long.", field: "password" });
    if (req.body.agree !== true) return res.status(400).json({ error: "You need to accept the terms to create an account.", field: "agree" });
    if (store.byEmail(email)) return res.status(409).json({ error: "An account with that email already exists. Log in instead.", field: "email" });
    const user = await store.createUser({ email, name, password });
    // the desk picked at sign-up: kept on the account, and its main tickers start the watchlist so the terminal opens on something
    const desk = typeof req.body.desk === "string" && DESK_CHOICES[req.body.desk] ? req.body.desk : null;
    if (desk) { user.desk = desk; user.watch.tickers = seedWatch(desk, desks); store.save(); }
    // the two email boxes at sign-up, ticked by default: the choice is kept, so it no longer follows DIGEST_DEFAULT
    let chose = false; for (const k of ["digest", "alerts"]) if (typeof req.body[k] === "boolean") { user[k] = req.body[k]; chose = true; } if (chose) store.save();
    setCookie(req, res, store.openSession(user.id), store.sessionMs);
    sendVerify(user, req).catch(() => {}); // the account works at once; the link only confirms the address
    res.status(201).json({ user: publicUser(user) });
  });

  r.post("/auth/login", async (req, res) => {
    const email = clean(req.body.email, 256).toLowerCase();
    if (!loginOk(req.ip + "|" + email)) return res.status(429).json({ error: "Too many attempts. Wait ten minutes and try again." });
    const user = store.byEmail(email);
    // Always run the hash so a wrong email and a wrong password take the same time.
    const ok = await checkPassword(String(req.body.password ?? ""), user ? user.pw : { salt: "00", hash: "00".repeat(64) });
    if (!user || !ok) return res.status(401).json({ error: "That email and password do not match an account." });
    setCookie(req, res, store.openSession(user.id), store.sessionMs);
    res.json({ user: publicUser(user) });
  });

  // Confirming an email address. The link in the mail lands here and goes on to the account page.
  r.get("/auth/verify", (req, res) => {
    const u = holder("verify", req.query.token);
    if (u) { u.verified = true; delete u.verify; store.save(); }
    res.redirect(302, u ? "/account?verified=1" : "/account?verified=0");
  });
  r.post("/auth/verify/send", need, async (req, res) => {
    if (req.user.verified) return res.json({ ok: true, verified: true });
    if (!mail || !mail.on) return res.status(503).json({ error: "Email is not set up on the server yet." });
    if (!resendOk(req.user.id)) return res.status(429).json({ error: "The link was sent a few times already. Check your inbox and spam folder, or try again in an hour." });
    const out = await sendVerify(req.user, req);
    return out.ok ? res.json({ ok: true }) : res.status(502).json({ error: "The email could not be sent. Try again in a few minutes." });
  });

  // Forgotten password. The answer is the same whether or not the address has an account, so this cannot be used to find out who has one.
  r.post("/auth/forgot", async (req, res) => {
    const email = clean(req.body.email, 256).toLowerCase();
    if (!EMAIL.test(email)) return res.status(400).json({ error: "Enter a valid email address.", field: "email" });
    if (!mail || !mail.on) return res.status(503).json({ error: "Password reset by email is not set up yet. Write to us from the address on your account and we will reset it by hand." });
    if (!forgotIp(req.ip)) return res.status(429).json({ error: "Too many requests from this connection. Try again in an hour." });
    const u = store.byEmail(email);
    if (u && forgotWho(u.id)) mail.send({ to: u.email, subject: "Reset your Karasu password", text: `${hello(u)}\n\nSomeone asked to reset the password for the Karasu account on this email address. If it was you, choose a new password here:\n${home(req)}/reset?token=${mint(u, "reset", HOUR)}\n\nThe link works for one hour and only once. If it was not you, ignore this message. Your password stays as it is.\n\nKarasu, by BlackCrown\n${home(req)}\n` }).catch(() => {});
    res.json({ ok: true });
  });
  r.post("/auth/reset", async (req, res) => {
    if (!resetOk(req.ip)) return res.status(429).json({ error: "Too many attempts. Try again in an hour." });
    const password = String(req.body.password ?? ""), u = holder("reset", req.body.token);
    if (!u) return res.status(400).json({ error: "This link has expired or was already used. Ask for a new one.", expired: true });
    if (password.length < 10) return res.status(400).json({ error: "Use a password of at least 10 characters.", field: "password" });
    if (password.length > 200) return res.status(400).json({ error: "That password is too long.", field: "password" });
    u.pw = await hashPassword(password); delete u.reset; u.verified = true; // the link reached this inbox, so the address is theirs
    store.closeOthers(u.id, null); store.save();
    setCookie(req, res, store.openSession(u.id), store.sessionMs);
    res.json({ user: publicUser(u) });
  });

  r.post("/auth/logout", (req, res) => { store.closeSession(req.token); setCookie(req, res, "0".repeat(64), 0); res.json({ ok: true }); });

  // The same as /me for a signed-in account, and a plain "nobody" for everyone else. The public pages ask this one, so a visitor
  // who is not signed in gets a 200 and the browser logs no failed request on every page.
  r.get("/session", (req, res) => { const u = req.user; res.set("Cache-Control", "no-store").json(u ? { user: { ...publicUser(u), devices: store.sessionCount(u.id) }, watch: u.watch } : { user: null }); });
  r.get("/me", need, (req, res) => res.set("Cache-Control", "no-store").json({ user: { ...publicUser(req.user), devices: store.sessionCount(req.user.id) }, watch: req.user.watch }));
  // name, and the two email settings: the weekly email (digest) and watchlist alerts. Only what is sent is changed.
  r.patch("/me", need, (req, res) => {
    const b = req.body || {};
    if ("name" in b) req.user.name = clean(b.name, 80);
    for (const k of ["digest", "alerts"]) if (typeof b[k] === "boolean") req.user[k] = b[k];
    store.save(); res.json({ user: publicUser(req.user) });
  });
  r.post("/me/signout-others", need, (req, res) => { store.closeOthers(req.user.id, req.token); store.save(); res.json({ ok: true, devices: store.sessionCount(req.user.id) }); });
  r.post("/me/password", need, async (req, res) => {
    const next = String(req.body.next ?? "");
    if (!(await checkPassword(String(req.body.current ?? ""), req.user.pw))) return res.status(401).json({ error: "Your current password is not right.", field: "current" });
    if (next.length < 10 || next.length > 200) return res.status(400).json({ error: "Use a new password of at least 10 characters.", field: "next" });
    req.user.pw = await hashPassword(next); store.closeOthers(req.user.id, req.token); store.save();
    res.json({ ok: true });
  });
  r.delete("/me", need, async (req, res) => {
    if (!(await checkPassword(String(req.body.password ?? ""), req.user.pw))) return res.status(401).json({ error: "That password is not right.", field: "password" });
    store.deleteUser(req.user.id); setCookie(req, res, "0".repeat(64), 0); res.json({ ok: true });
  });

  r.put("/watchlist", need, (req, res) => {
    const w = {};
    for (const k of ["tickers", "points", "ships"]) w[k] = (Array.isArray(req.body[k]) ? req.body[k] : []).filter((v) => typeof v === "string" && v.length < 40).slice(0, 200);
    req.user.watch = w; store.save(); res.json({ watch: w });
  });

  r.post("/contact", (req, res) => {
    if (!contactOk(req.ip)) return res.status(429).json({ error: "Too many messages from this connection. Email us instead." });
    const msg = { at: new Date().toISOString(), name: clean(req.body.name, 80), email: clean(req.body.email, 256), topic: clean(req.body.topic, 40), message: String(req.body.message ?? "").trim().slice(0, 4000), account: req.user ? req.user.email : null };
    if (!EMAIL.test(msg.email)) return res.status(400).json({ error: "Enter an email address we can reply to.", field: "email" });
    if (msg.message.length < 10) return res.status(400).json({ error: "Tell us a little more so we can help.", field: "message" });
    fs.mkdirSync(dataDir, { recursive: true }); fs.appendFileSync(path.join(dataDir, "contact.jsonl"), JSON.stringify(msg) + "\n", { mode: 0o600 });
    res.status(201).json({ ok: true });
  });

  // What the public pages need to know about pricing. Empty until the owner sets it.
  r.get("/config", (req, res) => res.json({ priceMonthly: env.PRICE_MONTHLY || null, priceYearly: env.PRICE_YEARLY || null, linkMonthly: env.CHECKOUT_LINK_MONTHLY || null, linkYearly: env.CHECKOUT_LINK_YEARLY || null, checkout: billing ? billing.plans() : null, founding: billing && billing.founding ? billing.founding() : null, bundle: bundleOf(env), mail: Boolean(mail && mail.on) }));

  return r;
}
