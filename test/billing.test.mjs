// Taking payment: Stripe Checkout sells the plan, and Stripe's signed webhook is the only thing that changes it.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { verify } from "../server/billing.mjs";
import { fake } from "./fake-sources.mjs";
import { boot, account } from "./helpers.mjs";

const WHSEC = "whsec_test_karasu_0000", ENV = { STRIPE_SECRET_KEY: "sk_test_karasu_0000", STRIPE_WEBHOOK_SECRET: WHSEC, STRIPE_PRICE_MONTHLY: "price_month_1", STRIPE_PRICE_YEARLY: "price_year_1", PUBLIC_URL: "https://karasu.test/", PRICE_MONTHLY: "$29.99 a month", PRICE_YEARLY: "$299", OWNER_EMAILS: "trader9@example.com" };
const sign = (body, secret = WHSEC, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${crypto.createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;
let n = 0;
const event = (type, object, created = Math.floor(Date.now() / 1000)) => JSON.stringify({ id: `evt_${++n}`, type, created, data: { object } });
const hook = (s, body, sig = sign(body)) => fetch(s.base + "/api/stripe/webhook", { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": sig }, body }).then(async (r) => ({ status: r.status, json: await r.json() }));
const sub = (status, extra = {}) => ({ id: "sub_1", customer: "cus_1", status, cancel_at_period_end: false, current_period_end: 1798761600, items: { data: [{ price: { recurring: { interval: "month" } } }] }, ...extra });

test("a webhook signature is checked against the exact bytes, the secret and the clock", () => {
  const body = '{"id":"evt_x"}', now = 1_800_000_000_000, t = now / 1000;
  assert.equal(verify(body, sign(body, WHSEC, t), WHSEC, now), true);
  assert.equal(verify(body + " ", sign(body, WHSEC, t), WHSEC, now), false, "one changed byte fails");
  assert.equal(verify(body, sign(body, "whsec_other", t), WHSEC, now), false);
  assert.equal(verify(body, sign(body, WHSEC, t - 900), WHSEC, now), false, "an old signature cannot be replayed");
  assert.equal(verify(body, `t=${t},v1=deadbeef,${sign(body, WHSEC, t).split(",")[1]}`, WHSEC, now), true, "any one valid signature in the header is enough");
  assert.equal(verify(body, "", WHSEC, now), false); assert.equal(verify(body, sign(body, WHSEC, t), "", now), false);
});

test("an account upgrades through Stripe, and only Stripe's signed word makes it paid", async () => {
  const s = await boot(ENV, { feedOptions: { auto: false, fetchFn: fake([]) } });
  try {
    const c = s.client(); await c.post("/api/auth/signup", account(1)); const me = s.store.byEmail("trader1@example.com");
    assert.deepEqual((await c.get("/api/config")).json.checkout, { monthly: true, yearly: true, founding: false });
    assert.equal((await c.get("/api/config")).json.founding, null, "no founding price unless it is set up");
    assert.equal((await s.client().post("/api/billing/checkout", { plan: "monthly" })).status, 401, "signed-out visitors cannot start a checkout");
    const view = (await c.get("/api/billing")).json;
    assert.deepEqual([view.on, view.plan, view.billing], [true, "free", null]);
    assert.equal((await c.post("/api/billing/checkout", { plan: "weekly" })).status, 400);
    const co = (await c.post("/api/billing/checkout", { plan: "yearly" })).json;
    assert.match(co.url, /^https:\/\/checkout\.stripe\.test\/c\/cs_test_1\?price=price_year_1&who=trader1@example\.com&back=https%3A%2F%2Fkarasu\.test%2Faccount%3Fpaid%3D1$/);
    assert.equal((await c.post("/api/billing/portal", {})).status, 400, "nothing to manage before a subscription exists");
    assert.equal((await c.get("/api/me")).json.user.plan, "free", "starting a checkout changes nothing");

    // a forged or stale call to the webhook changes nothing
    const done = event("checkout.session.completed", { mode: "subscription", client_reference_id: me.id, customer: "cus_1", subscription: "sub_1" });
    assert.equal((await hook(s, done, sign(done, "whsec_guess"))).status, 400);
    assert.equal((await hook(s, done, sign(done, WHSEC, Math.floor(Date.now() / 1000) - 3600))).status, 400);
    assert.equal((await c.get("/api/me")).json.user.plan, "free");

    // Stripe's own word does
    assert.deepEqual((await hook(s, done)).json, { received: true });
    assert.equal((await c.get("/api/me")).json.user.plan, "paid");
    assert.match((await c.get("/app/data.js")).text, /^window\.KARASU_PLAN="paid"/, "the terminal is sent the paid data");
    assert.deepEqual((await hook(s, done)).json, { received: true, duplicate: true }, "the same event twice is harmless");
    await hook(s, event("customer.subscription.updated", sub("active")));
    const paid = (await c.get("/api/billing")).json.billing;
    assert.deepEqual([paid.status, paid.interval, paid.periodEnd, paid.cancelAtPeriodEnd, paid.portal], ["active", "month", 1798761600000, false, true]);
    assert.equal((await c.post("/api/billing/checkout", { plan: "monthly" })).status, 400, "no second subscription on top of a live one");
    assert.equal((await c.post("/api/billing/portal", {})).json.url, "https://billing.stripe.test/p/cus_1");

    // cancel at the end of the period: still paid until Stripe says the subscription is gone
    await hook(s, event("customer.subscription.updated", sub("active", { cancel_at_period_end: true })));
    assert.deepEqual([(await c.get("/api/me")).json.user.plan, (await c.get("/api/billing")).json.billing.cancelAtPeriodEnd], ["paid", true]);
    await hook(s, event("invoice.payment_failed", { customer: "cus_1" }));
    assert.deepEqual([(await c.get("/api/me")).json.user.plan, (await c.get("/api/billing")).json.billing.status], ["paid", "past_due"], "a failed card keeps access while Stripe retries");
    const gone = Math.floor(Date.now() / 1000) + 5;
    await hook(s, event("customer.subscription.deleted", sub("canceled"), gone));
    assert.equal((await c.get("/api/me")).json.user.plan, "free");
    assert.match((await c.get("/app/data.js")).text, /^window\.KARASU_PLAN="free"/);
    await hook(s, event("customer.subscription.updated", sub("active"), gone - 60));
    assert.equal((await c.get("/api/me")).json.user.plan, "free", "an older event arriving late does not bring the plan back");
    assert.deepEqual((await hook(s, event("customer.subscription.updated", sub("active", { customer: "cus_unknown" })))).json, { received: true }, "an event for nobody we know is accepted and ignored");
  } finally { s.close(); }
});

test("an owner account stays paid whatever Stripe says, and billing is off without its settings", async () => {
  const s = await boot(ENV, { feedOptions: { auto: false, fetchFn: fake([]) } });
  try {
    const c = s.client(); await c.post("/api/auth/signup", account(9)); const me = s.store.byEmail("trader9@example.com");
    await hook(s, event("checkout.session.completed", { mode: "subscription", client_reference_id: me.id, customer: "cus_9", subscription: "sub_9" }));
    await hook(s, event("customer.subscription.deleted", sub("canceled", { id: "sub_9", customer: "cus_9" }), Math.floor(Date.now() / 1000) + 5));
    assert.equal((await c.get("/api/me")).json.user.plan, "paid");
  } finally { s.close(); }
  const off = await boot({});
  try {
    const c = off.client(); await c.post("/api/auth/signup", account(1));
    assert.equal((await c.get("/api/config")).json.checkout, null);
    assert.equal((await c.post("/api/billing/checkout", { plan: "monthly" })).status, 503);
    const body = event("checkout.session.completed", { mode: "subscription" });
    assert.equal((await hook(off, body)).status, 503);
  } finally { off.close(); }
});

test("the founding price: open only while places are left, and each founding payment takes a place", async () => {
  const s = await boot({ ...ENV, STRIPE_PRICE_FOUNDING: "price_found_1", PRICE_FOUNDING: "$14.99 a month", FOUNDING_LIMIT: "1", BUNDLE_PRICE: "$39.99 a month", BUNDLE_URL: "https://korvus.test/bundle" }, { feedOptions: { auto: false, fetchFn: fake([]) } });
  try {
    const c = s.client(); await c.post("/api/auth/signup", account(3)); const me = s.store.byEmail("trader3@example.com");
    const cfg = (await c.get("/api/config")).json;
    assert.deepEqual([cfg.checkout.founding, cfg.founding], [true, { price: "$14.99 a month", left: 1, limit: 1 }]);
    assert.deepEqual(cfg.bundle, { price: "$39.99 a month", url: "https://korvus.test/bundle" });
    assert.match((await c.post("/api/billing/checkout", { plan: "founding" })).json.url, /price=price_found_1/);
    await hook(s, JSON.stringify({ id: "evt_found_1", type: "checkout.session.completed", created: Math.floor(Date.now() / 1000), data: { object: { mode: "subscription", client_reference_id: me.id, customer: "cus_f", subscription: "sub_f", metadata: { karasu_user: me.id, karasu_plan: "founding" } } } }));
    assert.equal(me.billing.founding, true);
    const after = (await s.client().get("/api/config")).json;
    assert.deepEqual([after.checkout.founding, after.founding], [false, null], "the last place is taken, so the offer closes");
    const c2 = s.client(); await c2.post("/api/auth/signup", account(4));
    assert.equal((await c2.post("/api/billing/checkout", { plan: "founding" })).status, 400);
  } finally { await s.close(); }
});
