import test from "node:test";
import assert from "node:assert/strict";
import { boot, account } from "./helpers.mjs";

const TOKEN = "an-owner-token-long-enough";

test("the admin page is off without a proper token, and never opens to a customer", async () => {
  const off = await boot(); const a = off.client();
  assert.deepEqual((await a.get("/api/admin/session")).json, { enabled: false, signedIn: false });
  assert.equal((await a.post("/api/admin/login", { token: "" })).status, 503);
  assert.equal((await a.get("/api/admin/users")).status, 401);
  off.close();
  const short = await boot({ ADMIN_TOKEN: "short" }); // a weak token does not switch it on
  assert.equal((await short.client().post("/api/admin/login", { token: "short" })).status, 503);
  short.close();
  const s = await boot({ ADMIN_TOKEN: TOKEN }); const user = s.client(); await user.post("/api/auth/signup", account());
  for (const url of ["/api/admin/overview", "/api/admin/users", "/api/admin/messages", "/api/admin/keys"]) assert.equal((await user.get(url)).status, 401, url);
  assert.equal((await user.post("/api/admin/users/x/plan", { plan: "paid" })).status, 401);
  s.close();
});

test("the owner signs in with the token and gets a cookie that works only until sign-out", async () => {
  const s = await boot({ ADMIN_TOKEN: TOKEN }); const o = s.client();
  assert.equal((await o.post("/api/admin/login", { token: "not-the-token-at-all" })).status, 401);
  const r = await o.post("/api/admin/login", { token: TOKEN });
  assert.equal(r.status, 200);
  const set = r.headers.getSetCookie()[0];
  assert.match(set, /^karasu_admin=[0-9a-f]{64}; Path=\/api\/admin; HttpOnly; SameSite=Strict; Max-Age=43200$/);
  assert.equal(set.includes(TOKEN), false);
  assert.deepEqual((await o.get("/api/admin/session")).json, { enabled: true, signedIn: true });
  assert.equal((await o.get("/api/admin/overview")).status, 200);
  assert.equal((await o.post("/api/admin/login", { token: TOKEN }, { Origin: "https://evil.example" })).status, 403);
  await o.post("/api/admin/logout");
  assert.equal((await o.get("/api/admin/overview")).status, 401);
  s.close();
});

test("guessing the token is rate limited", async () => {
  const s = await boot({ ADMIN_TOKEN: TOKEN }); const o = s.client(); let last = 0;
  for (let i = 0; i < 9; i++) last = (await o.post("/api/admin/login", { token: "guess-number-" + i })).status;
  assert.equal(last, 429);
  assert.equal((await o.post("/api/admin/login", { token: TOKEN })).status, 429); // even the right token waits
  s.close();
});

test("the owner sees accounts, changes a plan, signs an account out, and reads messages", async () => {
  const s = await boot({ ADMIN_TOKEN: TOKEN, AISSTREAM_API_KEY: "", PRICE_MONTHLY: "$9.99 a month" });
  const u1 = s.client(), u2 = s.client(), o = s.client();
  await u1.post("/api/auth/signup", account(1)); await u2.post("/api/auth/signup", account(2));
  await u1.put("/api/watchlist", { tickers: ["PLTR", "HII"], points: ["hormuz"], ships: [] });
  await u2.put("/api/watchlist", { tickers: ["PLTR"], points: [], ships: [] });
  await u1.post("/api/contact", { name: "Trader 1", email: "trader1@example.com", topic: "My account", message: "Can I get an invoice for my plan?" });
  await o.post("/api/admin/login", { token: TOKEN });

  const ov = (await o.get("/api/admin/overview")).json;
  assert.deepEqual(ov.accounts, { total: 2, paid: 0, free: 2, new7: 2, seen7: 2 });
  assert.deepEqual(ov.messages, { total: 1, open: 1 });
  assert.deepEqual(ov.watching.tickers[0], ["PLTR", 2]);
  assert.equal(ov.ships.live, false); assert.equal(ov.pricing.PRICE_MONTHLY, true); assert.equal(ov.pricing.CHECKOUT_LINK_MONTHLY, false);
  assert.ok(ov.data.points > 90 && ov.data.live > 40 && ov.data.latest.when);

  const list = (await o.get("/api/admin/users")).json.users;
  assert.equal(list.length, 2);
  const t1 = list.find((u) => u.email === "trader1@example.com");
  assert.deepEqual([t1.plan, t1.watching, t1.sessions], ["free", 3, 1]);
  assert.equal(JSON.stringify(list).includes("salt"), false); // no password material leaves the server

  assert.equal((await o.post(`/api/admin/users/${t1.id}/plan`, { plan: "gold" })).status, 400);
  assert.equal((await o.post("/api/admin/users/nobody/plan", { plan: "paid" })).status, 404);
  assert.equal((await o.post(`/api/admin/users/${t1.id}/plan`, { plan: "paid" })).json.user.plan, "paid");
  assert.match((await u1.get("/app/data.js")).text, /^window\.KARASU_PLAN="paid";/);

  assert.equal((await o.post(`/api/admin/users/${t1.id}/signout`)).json.user.sessions, 0);
  assert.equal((await u1.get("/api/me")).status, 401);
  assert.equal((await u2.get("/api/me")).status, 200);

  const msgs = (await o.get("/api/admin/messages")).json.messages;
  assert.equal(msgs.length, 1); assert.equal(msgs[0].topic, "My account"); assert.equal(msgs[0].handled, null);
  assert.ok((await o.post(`/api/admin/messages/${msgs[0].id}`, { handled: true })).json.handled);
  assert.equal((await o.get("/api/admin/overview")).json.messages.open, 0);
  assert.equal((await o.post("/api/admin/messages/unknown", { handled: true })).status, 404);

  const keys = (await o.get("/api/admin/keys")).json.keys;
  assert.ok(keys.length > 10); assert.ok(keys.every((k) => typeof k.set === "boolean" && k.env));
  assert.equal(JSON.stringify(keys).includes(TOKEN), false); // names only, never values
  s.close();
});

test("the admin page itself is served, marked no-index, and holds no data", async () => {
  const s = await boot({ ADMIN_TOKEN: TOKEN }); const r = await s.client().get("/admin");
  assert.equal(r.status, 200); assert.equal(r.headers.get("x-robots-tag"), "noindex"); assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(r.text.includes(TOKEN), false);
  s.close();
});
