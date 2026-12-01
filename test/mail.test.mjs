// Mailed links: confirming an address and resetting a password. The transport is a stand-in that keeps what it is handed.
import test from "node:test";
import assert from "node:assert/strict";
import { startMail } from "../server/mail.mjs";
import { boot, account, wait } from "./helpers.mjs";

const box = () => { const sent = []; return { sent, transport: { sendMail: async (m) => { sent.push(m); } } }; };
const linkIn = (m) => /https:\/\/karasu\.test(\/\S+)/.exec(m.text)[1];
const ENV = { PUBLIC_URL: "https://karasu.test" };

test("mail is off without its settings, and never throws when sending fails", async () => {
  assert.deepEqual([startMail({ env: {}, log() {} }).on, startMail({ env: { SMTP_HOST: "h", SMTP_USER: "u", SMTP_PASS: "p", MAIL_FROM: "not-an-address" }, log() {} }).missing], [false, ["MAIL_FROM"]]);
  assert.deepEqual(await startMail({ env: {}, log() {} }).send({ to: "a@b.co", subject: "s", text: "t" }), { ok: false, reason: "off" });
  const logs = [], bad = startMail({ env: {}, log: (l) => logs.push(l), transport: { sendMail: async () => { throw new Error("535 Authentication Credentials Invalid"); } } });
  assert.deepEqual(await bad.send({ to: "a@b.co", subject: "s", text: "t" }), { ok: false, reason: "failed" });
  assert.match(logs[0], /not sent: 535/); assert.equal(bad.status().last.ok, false);
});

test("signing up sends a link that confirms the address, once", async () => {
  const m = box(), s = await boot(ENV, { feedOptions: { auto: false, mailTransport: m.transport } });
  try {
    const c = s.client(); const me = (await c.post("/api/auth/signup", account(1))).json.user;
    assert.equal(me.verified, false); await wait(30);
    assert.equal(m.sent.length, 1); assert.deepEqual([m.sent[0].to, m.sent[0].subject, m.sent[0].from], ["trader1@example.com", "Confirm your email for Karasu", "Karasu <no-reply@karasu.test>"]);
    assert.equal((await c.get("/api/config")).json.mail, true);
    const link = linkIn(m.sent[0]); assert.match(link, /^\/api\/auth\/verify\?token=[0-9a-f]{64}$/);
    assert.ok(!JSON.stringify(s.store.data).includes(link.split("=")[1]), "only the token's hash is kept");
    const bad = await c.get("/api/auth/verify?token=" + "0".repeat(64), {}, { redirect: "manual" });
    assert.equal((await c.get("/api/me")).json.user.verified, false, "a made-up token confirms nothing");
    await c.get(link); assert.equal((await c.get("/api/me")).json.user.verified, true);
    await c.get(link); assert.equal(m.sent.length, 1);
    assert.deepEqual((await c.post("/api/auth/verify/send", {})).json, { ok: true, verified: true }, "nothing more to send once confirmed");
    void bad;
  } finally { s.close(); }
});

test("an unconfirmed account can ask for the link again, a few times an hour", async () => {
  const m = box(), s = await boot(ENV, { feedOptions: { auto: false, mailTransport: m.transport } });
  try {
    const c = s.client(); await c.post("/api/auth/signup", account(2)); await wait(30);
    assert.equal((await s.client().post("/api/auth/verify/send", {})).status, 401);
    for (let i = 0; i < 3; i++) assert.equal((await c.post("/api/auth/verify/send", {})).status, 200);
    assert.equal((await c.post("/api/auth/verify/send", {})).status, 429);
    assert.equal(m.sent.length, 4);
    await c.get(linkIn(m.sent[0])); assert.equal((await c.get("/api/me")).json.user.verified, false, "an older link stops working when a newer one is sent");
    await c.get(linkIn(m.sent[3])); assert.equal((await c.get("/api/me")).json.user.verified, true);
  } finally { s.close(); }
});

test("a forgotten password is reset through a mailed link that works once and signs every device out", async () => {
  const m = box(), s = await boot(ENV, { feedOptions: { auto: false, mailTransport: m.transport } });
  try {
    const phone = s.client(), laptop = s.client(), visitor = s.client(); const acct = account(3);
    await phone.post("/api/auth/signup", acct); await laptop.post("/api/auth/login", acct); await wait(30); m.sent.length = 0;
    assert.equal((await visitor.post("/api/auth/forgot", { email: "nope" })).status, 400);
    assert.deepEqual((await visitor.post("/api/auth/forgot", { email: "nobody@example.com" })).json, { ok: true }, "an address with no account gets the same answer");
    assert.deepEqual((await visitor.post("/api/auth/forgot", { email: "Trader3@Example.com" })).json, { ok: true }); await wait(30);
    assert.equal(m.sent.length, 1); assert.equal(m.sent[0].subject, "Reset your Karasu password");
    const token = /\/reset\?token=([0-9a-f]{64})/.exec(m.sent[0].text)[1];
    assert.equal((await visitor.get("/reset?token=" + token)).status, 200, "the page the link opens exists");
    assert.equal((await visitor.post("/api/auth/reset", { token: "f".repeat(64), password: "a-brand-new-password" })).status, 400);
    assert.match((await visitor.post("/api/auth/reset", { token, password: "short" })).json.error, /at least 10/);
    const done = await visitor.post("/api/auth/reset", { token, password: "a-brand-new-password" });
    assert.deepEqual([done.status, done.json.user.email, done.json.user.verified], [200, "trader3@example.com", true]);
    assert.equal((await visitor.get("/api/me")).status, 200, "the person who reset is signed in");
    assert.equal((await phone.get("/api/me")).status, 401); assert.equal((await laptop.get("/api/me")).status, 401);
    assert.equal((await s.client().post("/api/auth/login", acct)).status, 401, "the old password is gone");
    assert.equal((await s.client().post("/api/auth/login", { ...acct, password: "a-brand-new-password" })).status, 200);
    assert.match((await s.client().post("/api/auth/reset", { token, password: "another-new-password" })).json.error, /expired or was already used/);
    // a link is good for one hour
    await visitor.post("/api/auth/forgot", { email: acct.email }); await wait(30);
    const late = /token=([0-9a-f]{64})/.exec(m.sent[1].text)[1]; s.store.byEmail(acct.email).reset.exp = Date.now() - 1000;
    assert.equal((await s.client().post("/api/auth/reset", { token: late, password: "another-new-password" })).status, 400);
    // and one address cannot be mailed more than three times an hour
    for (let i = 0; i < 4; i++) await visitor.post("/api/auth/forgot", { email: acct.email }); await wait(30);
    assert.equal(m.sent.length, 3);
  } finally { s.close(); }
});

test("with mail off the forgot page says how to get help, and signing up still works", async () => {
  const s = await boot({});
  try {
    const c = s.client(); assert.equal((await c.post("/api/auth/signup", account(4))).status, 201);
    assert.equal((await c.get("/api/config")).json.mail, false);
    const r = await c.post("/api/auth/forgot", { email: "trader4@example.com" });
    assert.equal(r.status, 503); assert.match(r.json.error, /reset it by hand/);
    assert.equal((await c.post("/api/auth/verify/send", {})).status, 503);
  } finally { s.close(); }
});
