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
  assert.ok(ov.data.points === ov.data.live && ov.data.live > 40 && ov.data.latest.when); // planned points are not shown, so they are not counted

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

// ---- backups and alerts ----
test("the accounts are copied once a day, a bad copy throws nothing away, and old copies age out", async () => {
  const fs = await import("node:fs"); const os = await import("node:os"); const path = await import("node:path");
  const { startBackups } = await import("../server/backup.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "karasu-bk-")), storeFile = path.join(dir, "store.json");
  fs.writeFileSync(storeFile, JSON.stringify({ users: { a: { email: "a@example.com" }, b: { email: "b@example.com" } }, sessions: {} }));
  fs.writeFileSync(path.join(dir, "contact.jsonl"), '{"message":"hello"}\n');
  let t = Date.UTC(2026, 11, 1, 9, 0, 0); const logs = [];
  const bk = startBackups({ env: {}, dataDir: dir, storeFile, log: (m) => logs.push(m), now: () => t, auto: false });
  const one = bk.run();
  assert.equal(one.ok, true); assert.deepEqual(one.made.map((m) => [m.file, m.rows]), [["store-2026-12-01.json", 2], ["contact-2026-12-01.jsonl", 1]]);
  assert.equal(fs.statSync(path.join(bk.dir, "store-2026-12-01.json")).mode & 0o777, 0o600);
  assert.deepEqual(bk.run().made, [], "one copy a day unless asked"); assert.equal(bk.run({ force: true }).made.length, 2);
  for (let d = 1; d <= 35; d++) { t += 86_400_000; bk.tick(); }                                   // five weeks go by
  const st = bk.status(); assert.equal(st.keepDays, 30); assert.equal(st.days, 31); assert.equal(st.newest, "2027-01-05"); assert.equal(st.oldest, "2026-12-06");
  // the accounts file goes bad: the run fails, says so, and every older copy is still there
  fs.writeFileSync(storeFile, '{"users": '); t += 86_400_000;
  const bad = bk.run(); assert.equal(bad.ok, false); assert.ok(bk.status().error.text); assert.equal(bk.status().days, 31);
  assert.equal(JSON.parse(fs.readFileSync(path.join(bk.dir, "store-2027-01-05.json"), "utf8")).users.a.email, "a@example.com");
  assert.equal(startBackups({ env: { BACKUP_KEEP_DAYS: "7" }, dataDir: dir, storeFile, auto: false }).status().keepDays, 7);
});

test("alerts speak once when something has been down long enough, once a day after, once when it is back, and never leak an address", async () => {
  const { startAlerts, scrub } = await import("../server/alerts.mjs");
  const HOOK = "https://discord.com/api/webhooks/123456789012345678/abcDEF_ghi-jkl"; const posts = []; let t = Date.UTC(2026, 11, 1, 9, 0, 0), state = [], fail = false;
  const fetchFn = async (url, init) => { if (fail) throw new Error("connect ECONNREFUSED " + url); posts.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 204 }; };
  const logs = [], al = startAlerts({ env: { ALERT_WEBHOOK_URL: HOOK }, fetchFn, now: () => t, auto: false, watch: () => state, site: "https://karasu.example.com", log: (m) => logs.push(m) });
  assert.equal(al.on, true);
  state = [{ key: "feed:eia", bad: false, what: "The EIA feed" }, { key: "mail", bad: false, what: "Mail" }];
  assert.deepEqual(await al.check(), [], "nothing is posted while everything works");
  state = [{ key: "feed:eia", bad: true, what: "The EIA feed", why: "EIA answered 503", hold: 20 * 60_000, then: "It tries again on its own." }, { key: "mail", bad: true, what: "Mail", why: "Email address is not verified: trader7@example.com" }];
  let out = await al.check(); assert.equal(out.length, 1, "mail has no hold, the feed is still inside its hold");
  assert.match(out[0], /\*\*Mail is down\*\* \(karasu\.example\.com\)/); assert.ok(!/trader7|@example/.test(out[0])); assert.match(out[0], /\[address\]/);
  t += 10 * 60_000; assert.deepEqual(await al.check(), []);
  t += 11 * 60_000; out = await al.check(); assert.equal(out.length, 1); assert.match(out[0], /The EIA feed is down[\s\S]*EIA answered 503[\s\S]*tries again/);
  t += 60 * 60_000; assert.deepEqual(await al.check(), [], "it does not repeat itself within the day");
  t += 24 * 60 * 60_000; out = await al.check(); assert.equal(out.length, 2); assert.match(out.join("\n"), /is still down[\s\S]*Down for 25 hours/);
  state = [{ key: "feed:eia", bad: false, what: "The EIA feed" }, { key: "mail", bad: true, what: "Mail", why: "still failing" }];
  out = await al.check(); assert.equal(out.length, 1); assert.match(out[0], /\*\*The EIA feed is back\*\*[\s\S]*down for 25 hours/);
  assert.deepEqual(al.status().open, ["mail"]); assert.equal(posts.length, 5);
  assert.ok(posts.every((p) => p.url === HOOK && p.body.username === "Karasu" && p.body.allowed_mentions.parse.length === 0));
  // a thing that broke and mended inside its hold is never mentioned
  state = [{ key: "ships", bad: true, what: "The ship feed", hold: 15 * 60_000 }]; await al.check(); t += 5 * 60_000; state = [{ key: "ships", bad: false, what: "The ship feed" }];
  assert.deepEqual(await al.check(), []);
  // Discord unreachable: the failure is logged without the webhook address
  fail = true; const r = await al.post("x"); assert.equal(r.ok, false); assert.ok(!logs.join(" ").includes("abcDEF_ghi-jkl")); assert.match(logs.join(" "), /\[webhook\]/);
  // not a Discord address, or none: off, and it says why
  assert.equal(startAlerts({ env: { ALERT_WEBHOOK_URL: "https://example.com/hook" }, auto: false }).on, false);
  assert.equal(startAlerts({ env: {}, auto: false }).missing, "ALERT_WEBHOOK_URL");
  assert.equal(scrub("token 0123456789abcdefghijklmnopqrstuvwxyzABCD for bob@corp.io"), "token [key] for [address]");
});

test("contact messages older than the privacy policy allows are deleted, and nothing else is touched", async () => {
  const fs = await import("node:fs"); const os = await import("node:os"); const path = await import("node:path"); const crypto = await import("node:crypto");
  const { startBackups } = await import("../server/backup.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "karasu-msg-")), file = path.join(dir, "contact.jsonl"), t = Date.UTC(2026, 11, 4, 12, 0, 0), day = 86_400_000;
  const msg = (daysAgo, email) => ({ at: new Date(t - daysAgo * day).toISOString(), name: "A", email, message: "hello" });
  const old = msg(400, "old@example.com"), edge = msg(364, "edge@example.com"), fresh = msg(2, "new@example.com");
  fs.writeFileSync(file, [old, edge, fresh].map((m) => JSON.stringify(m)).join("\n") + "\nnot json at all\n");
  const idOf = (m) => crypto.createHash("sha256").update(m.at + "|" + m.email).digest("hex").slice(0, 16);
  const store = { data: { handled: { [idOf(old)]: "2025-11-01T00:00:00Z", [idOf(fresh)]: "2026-12-03T00:00:00Z" } }, saved: 0, save() { this.saved++; }, flush() {} };
  const logs = [], bk = startBackups({ env: {}, dataDir: dir, storeFile: null, store, log: (m) => logs.push(m), now: () => t, auto: false });
  assert.equal(bk.status().messageDays, 365);
  assert.equal(bk.run().ok, true);                                   // the daily pass does the tidying
  const left = fs.readFileSync(file, "utf8").split("\n").filter(Boolean);
  assert.deepEqual(left, [JSON.stringify(edge), JSON.stringify(fresh), "not json at all"], "only the message past 12 months went, and a line it cannot read is left alone");
  assert.deepEqual(Object.keys(store.data.handled), [idOf(fresh)]); assert.equal(store.saved, 1);
  assert.match(logs.join(" "), /deleted 1 contact message older than 365 days/);
  assert.ok(!fs.readFileSync(path.join(bk.dir, "contact-2026-12-04.jsonl"), "utf8").includes("old@example.com"), "the deleted message is not carried into the new copy");
  assert.equal(bk.tidy(), 0, "nothing left to delete");
  assert.equal(startBackups({ env: { MESSAGE_KEEP_DAYS: "90" }, dataDir: dir, storeFile: null, auto: false }).status().messageDays, 90);
});
