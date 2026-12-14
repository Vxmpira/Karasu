// Taking payment. Stripe Checkout sells the subscription, Stripe's billing portal lets a customer cancel or change a card,
// and Stripe's webhook is the only thing that moves an account between free and paid. No card detail ever reaches this server.
//
// Settings, in .env only:
//   STRIPE_SECRET_KEY       the secret key of the Stripe account
//   STRIPE_WEBHOOK_SECRET   the signing secret of the webhook endpoint that points at /api/stripe/webhook
//   STRIPE_PRICE_MONTHLY    the id of the monthly price (price_...)
//   STRIPE_PRICE_YEARLY     the id of the yearly price. One of the two prices is enough to open the paid plan
//   STRIPE_PRICE_FOUNDING   optional: the id of a lower monthly price for the first members. Off unless set
//   PRICE_FOUNDING          optional: how the founding price reads on the site, like "$14.99 a month"
//   FOUNDING_LIMIT          optional: how many accounts can take the founding price (100 if not set)
//   PUBLIC_URL              optional: where the site lives, for the pages Stripe sends people back to
import express from "express";
import crypto from "node:crypto";
import { limiter, guardWrites } from "./auth.mjs";
import { foundingLeft } from "./growth.mjs";

const API = "https://api.stripe.com/v1";
const LIVE = new Set(["active", "trialing", "past_due"]); // past_due keeps access while Stripe retries the card
const flat = (o, pre = "") => Object.entries(o).flatMap(([k, v]) => (v === undefined || v === null ? [] : typeof v === "object" ? flat(v, pre ? `${pre}[${k}]` : k) : [[pre ? `${pre}[${k}]` : k, String(v)]]));

/** True when the body was signed by Stripe with this endpoint's secret, within five minutes of now. */
export function verify(raw, header, secret, now = Date.now(), tolerance = 300) {
  const parts = String(header || "").split(",").map((p) => p.trim()), t = (parts.find((p) => p.startsWith("t=")) || "").slice(2);
  if (!secret || !/^\d+$/.test(t) || Math.abs(now / 1000 - Number(t)) > tolerance) return false;
  const want = crypto.createHmac("sha256", secret).update(`${t}.${raw}`).digest();
  return parts.filter((p) => p.startsWith("v1=")).some((p) => { const got = Buffer.from(p.slice(3), "hex"); return got.length === want.length && crypto.timingSafeEqual(got, want); });
}

export function startBilling({ env = process.env, store, log = console.log, fetchFn = fetch, now = Date.now } = {}) {
  const key = String(env.STRIPE_SECRET_KEY || "").trim(), whsec = String(env.STRIPE_WEBHOOK_SECRET || "").trim();
  const prices = { monthly: String(env.STRIPE_PRICE_MONTHLY || "").trim(), yearly: String(env.STRIPE_PRICE_YEARLY || "").trim() };
  const missing = [["STRIPE_SECRET_KEY", key], ["STRIPE_WEBHOOK_SECRET", whsec], ["STRIPE_PRICE_MONTHLY or STRIPE_PRICE_YEARLY", prices.monthly || prices.yearly]].filter((x) => !x[1]).map((x) => x[0]);
  const on = !missing.length, foundingPrice = String(env.STRIPE_PRICE_FOUNDING || "").trim(), limit = Math.max(0, Number(env.FOUNDING_LIMIT ?? 100) || 0);
  const left = () => foundingLeft(Object.values(store.data.users || {}), limit), foundingOpen = () => on && Boolean(foundingPrice) && left() > 0;
  const plans = () => (on ? { monthly: Boolean(prices.monthly), yearly: Boolean(prices.yearly), founding: foundingOpen() } : null);
  /** The founding offer as the site shows it, or null when it is off or every place is taken. */
  const founding = () => (foundingOpen() ? { price: String(env.PRICE_FOUNDING || "").trim() || null, left: left(), limit } : null);
  const owner = (u) => Boolean(store.owners && store.owners.has(u.email));
  const home = (req) => String(env.PUBLIC_URL || "").trim().replace(/\/+$/, "") || `https://${req.get("host")}`;

  // The last thing that went wrong on each side, for the owner's alerts. Cleared by the next thing that goes right.
  const trouble = { api: null, hook: null };
  async function stripe(path, params) {
    let res;
    try { res = await fetchFn(API + path, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(flat(params)).toString(), signal: AbortSignal.timeout(15_000) }); }
    catch { trouble.api = { at: now(), text: "Stripe could not be reached." }; throw new Error("Stripe could not be reached. Try again in a moment."); }
    const j = await res.json().catch(() => null);
    if (!res.ok || !j) { log(`[billing] Stripe said ${res.status}: ${String(j && j.error && j.error.message || "").slice(0, 160)}`); trouble.api = { at: now(), text: `Stripe said ${res.status}: ${String(j && j.error && j.error.message || "").slice(0, 160)}` }; throw new Error("Stripe turned the request down. Nothing was charged."); }
    trouble.api = null; return j;
  }

  // ---- the webhook: Stripe tells us what happened, and only this changes a plan ----
  const byCustomer = (id) => (id ? Object.values(store.data.users).find((u) => u.billing && u.billing.customer === id) : null);
  function apply(ev) {
    const o = (ev.data && ev.data.object) || {}, at = (ev.created || 0) * 1000;
    if (ev.type === "checkout.session.completed") {
      if (o.mode !== "subscription") return "ignored";
      const u = store.data.users[o.client_reference_id] || store.data.users[(o.metadata || {}).karasu_user]; if (!u) return "no account";
      u.billing = { ...(u.billing || {}), customer: o.customer, subscription: o.subscription, status: (u.billing && u.billing.subscription === o.subscription && u.billing.status) || "active", since: (u.billing && u.billing.since) || now() };
      if ((o.metadata || {}).karasu_plan === "founding") u.billing.founding = true; // kept for good, so the place stays counted
      u.plan = "paid"; return "paid";
    }
    if (ev.type === "customer.subscription.created" || ev.type === "customer.subscription.updated" || ev.type === "customer.subscription.deleted") {
      const u = byCustomer(o.customer) || store.data.users[(o.metadata || {}).karasu_user]; if (!u) return "no account";
      if (u.billing && u.billing.eventAt > at) return "stale"; // events can arrive out of order: the newest one stands
      const item = (o.items && o.items.data && o.items.data[0]) || {}, gone = ev.type === "customer.subscription.deleted", end = o.current_period_end || item.current_period_end;
      u.billing = { ...(u.billing || {}), customer: o.customer, subscription: o.id, status: gone ? "canceled" : o.status, interval: (item.price && item.price.recurring && item.price.recurring.interval) || (u.billing && u.billing.interval) || "",
        periodEnd: end ? end * 1000 : (u.billing && u.billing.periodEnd) || null, cancelAtPeriodEnd: !gone && Boolean(o.cancel_at_period_end), eventAt: at, since: (u.billing && u.billing.since) || now() };
      const live = !gone && LIVE.has(o.status);
      if (!owner(u)) u.plan = live ? "paid" : "free";
      return live ? "paid" : "free";
    }
    if (ev.type === "invoice.payment_failed") { const u = byCustomer(o.customer); if (!u) return "no account"; u.billing.status = "past_due"; return "past due"; }
    return "ignored";
  }
  function webhook(req, res) {
    if (!whsec) return res.status(503).json({ error: "Billing is not set up." });
    const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
    if (!verify(raw, req.get("stripe-signature"), whsec, now())) {
      // Anyone can post junk here, so only a request that carries Stripe's header counts as a sign that the signing secret is wrong.
      if (req.get("stripe-signature")) trouble.hook = { at: now(), text: "An event from Stripe failed its signature check, so it was ignored. If the signing secret was changed in Stripe, STRIPE_WEBHOOK_SECRET in .env has to match it. Until it does, payments will not move accounts to paid." };
      return res.status(400).json({ error: "Bad signature." });
    }
    let ev; try { ev = JSON.parse(raw); } catch { return res.status(400).json({ error: "Not JSON." }); }
    const seen = (store.data.stripeEvents ||= []);
    if (seen.includes(ev.id)) return res.json({ received: true, duplicate: true });
    const outcome = apply(ev); seen.push(ev.id);
    trouble.hook = outcome === "no account" ? { at: now(), text: `Stripe sent ${ev.type} for a customer that matches no account here. Someone may have paid without being moved to paid. Check the customer in Stripe.` } : null; if (seen.length > 300) seen.splice(0, seen.length - 300);
    store.save(); if (outcome !== "ignored") log(`[billing] ${ev.type}: ${outcome}`);
    res.json({ received: true });
  }

  // ---- what a signed-in account can do ----
  const r = express.Router(), tryOk = limiter(8, 10 * 60_000);
  r.use(express.json({ limit: "4kb" })); r.use(guardWrites);
  r.use((req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  const view = (u) => ({ on, plans: plans(), plan: u.plan, owner: owner(u), billing: u.billing ? { status: u.billing.status, interval: u.billing.interval || "", periodEnd: u.billing.periodEnd || null, cancelAtPeriodEnd: Boolean(u.billing.cancelAtPeriodEnd), portal: Boolean(u.billing.customer) } : null });
  r.get("/", (req, res) => res.json(view(req.user)));
  r.post("/checkout", async (req, res) => {
    const u = req.user, plan = req.body.plan;
    if (!on) return res.status(503).json({ error: "The paid plan is not open yet." });
    const price = plan === "founding" ? (foundingOpen() ? foundingPrice : "") : prices[plan];
    if (plan === "founding" && !price) return res.status(400).json({ error: "The founding price is no longer open. Pick monthly or yearly." });
    if (!price) return res.status(400).json({ error: "Pick monthly or yearly." });
    if (u.billing && u.billing.subscription && LIVE.has(u.billing.status)) return res.status(400).json({ error: "This account already has a subscription. Use Manage billing to change it." });
    if (!tryOk(u.id)) return res.status(429).json({ error: "That is a lot of tries. Give it ten minutes." });
    try {
      const s = await stripe("/checkout/sessions", { mode: "subscription", line_items: { 0: { price, quantity: 1 } }, client_reference_id: u.id,
        ...(u.billing && u.billing.customer ? { customer: u.billing.customer } : { customer_email: u.email }), allow_promotion_codes: true,
        metadata: { karasu_user: u.id, karasu_plan: plan }, subscription_data: { metadata: { karasu_user: u.id, karasu_plan: plan } }, success_url: `${home(req)}/account?paid=1`, cancel_url: `${home(req)}/account` });
      res.json({ url: s.url });
    } catch (e) { res.status(502).json({ error: e.message }); }
  });
  r.post("/portal", async (req, res) => {
    const u = req.user;
    if (!key) return res.status(503).json({ error: "Billing is not set up." });
    if (!u.billing || !u.billing.customer) return res.status(400).json({ error: "This account has no subscription to manage." });
    try { const s = await stripe("/billing_portal/sessions", { customer: u.billing.customer, return_url: `${home(req)}/account` }); res.json({ url: s.url }); }
    catch (e) { res.status(502).json({ error: e.message }); }
  });

  if (on) log(`[billing] on. Plans: ${Object.keys(prices).filter((k) => prices[k]).concat(foundingPrice ? ["founding"] : []).join(", ")}.`);
  return { on, missing, plans, founding, webhook, routes: r, status: () => ({ on, missing, plans: plans(), trouble: { ...trouble } }) };
}
