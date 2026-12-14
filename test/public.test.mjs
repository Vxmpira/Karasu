import test from "node:test";
import assert from "node:assert/strict";
import { boot } from "./helpers.mjs";
import { fake, NOW } from "./fake-sources.mjs";
import { readFileSync, readdirSync } from "node:fs";

test("link previews and the sitemap use the site's real address, and the finished legal pages are in search", async () => {
  const s = await boot({ PUBLIC_URL: "https://karasu.example.com/" }); const c = s.client();
  try {
    const home = await c.get("/");
    assert.match(home.text, /<link rel="canonical" href="https:\/\/karasu\.example\.com\/">/);
    assert.match(home.text, /<meta property="og:image" content="https:\/\/karasu\.example\.com\/img\/og\.jpg">/);
    assert.match(home.text, /<meta property="og:title" content="[^"]*Karasu[^"]*">/); assert.match(home.text, /<meta name="twitter:card" content="summary_large_image">/);
    assert.ok(!/name="robots"/.test(home.text), "the front page is indexed");
    assert.match((await c.get("/signup")).text, /<link rel="canonical" href="https:\/\/karasu\.example\.com\/signup">/);
    // the legal pages were finished on Dec 4th, 2026: no blank is left in any of them, so none is held back from search
    for (const p of ["/terms", "/privacy", "/disclosure"]) { const r = await c.get(p); assert.equal(r.status, 200); assert.ok(!/name="robots"/.test(r.text), p + " is indexed"); assert.ok(!/\[[A-Z][A-Z ,]{3,40}\]/.test(r.text), p + " has no blank left"); assert.match(r.text, /Effective Dec 4th, 2026/); }
    assert.match((await c.get("/terms")).text, /governed by the laws of the State of Texas/);
    const pv = (await c.get("/privacy")).text; assert.match(pv, /keep these logs for 14 days/); assert.match(pv, /removed within 30 days\. Contact messages are kept for 12 months and then deleted/);
    const robots = await c.get("/robots.txt"); for (const off of ["/app/", "/map", "/tickers", "/futures", "/desks", "/sources", "/profile", "/api/", "/admin"]) assert.ok(robots.text.includes("Disallow: " + off + "\n"), off); assert.match(robots.text, /Sitemap: https:\/\/karasu\.example\.com\/sitemap\.xml/);
    const map = (await c.get("/sitemap.xml")).text, locs = [...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace("https://karasu.example.com", ""));
    assert.deepEqual(locs.slice(0, 10), ["/", "/see", "/about", "/changelog", "/signup", "/contact", "/terms", "/privacy", "/disclosure", "/companies"]);
    assert.ok(locs.includes("/company/WMT") && locs.includes("/company/PLTR"), "companies with something on the map are in the sitemap");
    assert.ok(locs.length < 200, "companies with nothing on the map stay out of the sitemap: " + locs.length);
    assert.equal((await c.get("/forgot")).headers.get("x-robots-tag"), "noindex"); assert.equal((await c.get("/admin")).headers.get("x-robots-tag"), "noindex");
    for (const f of ["/img/og.jpg", "/img/favicon.svg"]) assert.equal((await c.get(f)).status, 200, f);
    assert.match(home.text, /<link rel="icon" href="\/img\/favicon\.svg"/);
  } finally { s.close(); }
  const bare = await boot({}); const b = bare.client();
  try {
    const home = await b.get("/"); assert.ok(!/rel="canonical"|og:image/.test(home.text), "no address, no absolute links"); assert.match(home.text, /og:title/);
    assert.equal((await b.get("/sitemap.xml")).status, 404); assert.ok(!/Sitemap:/.test((await b.get("/robots.txt")).text));
  } finally { bare.close(); }
});

test("the public coverage route names the feeds that are working, and nothing else", async () => {
  const s = await boot({}, { feedOptions: { auto: false, fetchFn: fake(), pause: async () => {}, today: NOW } }); const c = s.client();
  try {
    assert.deepEqual((await c.get("/api/coverage")).json, { live: [] }, "no sign-in needed, and nothing is live before a feed has run");
    await s.feeds.run("cftc"); await s.feeds.run("treasury");
    const cov = await c.get("/api/coverage"); assert.deepEqual(cov.json, { live: ["cftc", "treasury"] }); assert.match(cov.headers.get("cache-control"), /max-age=60/);
  } finally { s.close(); }
});

test("planned points are sent to no one's list: the front page and the admin count only what is shown", async () => {
  const s = await boot({ ADMIN_TOKEN: "an-admin-token-of-enough-length" }); const c = s.client();
  try {
    const home = (await c.get("/")).text, n = Number((/<b>(\d+)<\/b><span>data points on the map<\/span>/.exec(home) || [])[1]);
    assert.ok(n > 40 && n < 60, "the front page counts points that carry data: " + n);
    assert.ok(!/early access|prototype|Loaded by hand|Coverage at launch/i.test(home));
    assert.match(home, /Futures prices are live on the paid plan and 15 minutes delayed on the free plan/);
    assert.match(home, /<tr data-cov="census"><td>Goods<\/td>/);
  } finally { s.close(); }
});

test("the server's own watch list runs clean, and a failed mail reaches the alert channel without the customer's address", async () => {
  const { account, wait } = await import("./helpers.mjs");
  const posts = [], hook = async (url, init) => { posts.push(JSON.parse(init.body).content); return { ok: true, status: 204 }; };
  let broken = false; const transport = { sendMail: async (m) => { if (broken) throw new Error(`554 Message rejected: Email address is not verified: ${m.to}`); } };
  const s = await boot({ PUBLIC_URL: "https://karasu.test", ALERT_WEBHOOK_URL: "https://discord.com/api/webhooks/123456789012345678/abcDEF_ghi-jkl", STRIPE_SECRET_KEY: "sk_test_karasu_0000", STRIPE_WEBHOOK_SECRET: "whsec_test_karasu_0000", STRIPE_PRICE_MONTHLY: "price_m", STRIPE_PRICE_YEARLY: "price_y" },
    { feedOptions: { auto: false, fetchFn: fake(), pause: async () => {}, today: NOW, mailTransport: transport, alerts: { fetchFn: hook } } });
  try {
    assert.equal(s.alerts.on, true);
    assert.deepEqual(await s.alerts.check(), [], "every item on the watch list reads its state without an error, and nothing is wrong");
    const c = s.client(); await c.post("/api/auth/signup", account()); await wait(50);
    assert.deepEqual(await s.alerts.check(), [], "mail that went out is not news");
    broken = true; const c2 = s.client(); await c2.post("/api/auth/signup", account(2)); await wait(50);
    const out = await s.alerts.check(); assert.equal(out.length, 1); assert.match(out[0], /\*\*Mail is down\*\* \(karasu\.test\)[\s\S]*554 Message rejected[\s\S]*not going out/);
    assert.ok(!/trader2|@example\.com/.test(posts.join(" ")), "the address that failed is never posted");
    // a Stripe event that fails its signature check is reported once, with what to do about it
    await c.post("/api/stripe/webhook", { id: "evt_1" }, { "stripe-signature": "t=1,v1=00" });
    const hookOut = await s.alerts.check(); assert.equal(hookOut.length, 1); assert.match(hookOut[0], /The Stripe webhook is down[\s\S]*STRIPE_WEBHOOK_SECRET/);
    assert.equal((await c.post("/api/stripe/webhook", { id: "evt_2" })).status, 400); // junk with no Stripe header is refused and is not news
    assert.deepEqual(s.alerts.status().open.sort(), ["mail", "stripe-hook"]);
  } finally { s.close(); }
});

test("everything shown names a source of its own, and the Energy desk holds no typed-in figure", () => {
  const at = (f) => new URL("../web/app/" + f, import.meta.url), w = {}; new Function("window", readFileSync(at("data.js"), "utf8"))(w);
  const K = w.KARASU, shown = K.points.filter((p) => p.hot);
  for (const p of shown) { assert.ok(p.src && p.src.length > 8, p.id + " names its source"); assert.ok(p.when, p.id + " carries its date"); }
  /* the three points that cited an unnamed post are off the map: the two straits wait, hidden, for a source of their own */
  assert.deepEqual(["hormuz", "bab", "albateen"].map((id) => { const p = K.points.find((x) => x.id === id); return p ? p.hot : null; }), [false, false, null]);
  for (const f of readdirSync(at(""))) if (/\.(js|html)$/.test(f)) assert.ok(!/reference post|AL BATEEN|Fujairah/i.test(readFileSync(at(f), "utf8")), f + " still carries the unsourced post");
  for (const f of K.feed) if (f[5]) assert.ok(shown.some((p) => p.id === f[5]), "a feed row opens a point that is shown: " + f[2]);
  for (const p of K.points) for (const c of p.corr || []) assert.ok(K.points.some((x) => x.id === c[0]), p.id + " links to a point that exists: " + c[0]);
  /* a figure on the Energy desk arrives from a feed or is not there: nothing typed in can stand in for it when a feed is down */
  const e = K.desks.energy; assert.deepEqual([e.kpis, e.brent, e.range, e.positioning, e.drivers], [[], [], null, null, []]);
  assert.ok(!/\d/.test(e.read.text + e.checks.join(" ")), "the typed read and checks carry no figure");
  assert.equal(K.tickers["/BZ"].kpis, undefined);
});

test("the open map and the company pages show facts to anyone, and keep the read for accounts", async () => {
  const s = await boot({ PUBLIC_URL: "https://karasu.example.com/" }); const c = s.client();
  try {
    const see = await c.get("/see"); assert.equal(see.status, 200); assert.match(see.text, /id="see-map"/); assert.match(see.text, /<link rel="canonical" href="https:\/\/karasu\.example\.com\/see">/);
    assert.equal((await c.get("/app/basemap.js")).status, 200, "the map style is open"); assert.equal((await c.get("/app/data.js")).status, 302, "the terminal's data is not");
    const pts = (await c.get("/api/public/points")).json; assert.ok(pts.points.length > 40);
    for (const p of pts.points) for (const k of ["read", "readLabel", "tone", "horizon", "checks", "tied", "corr"]) assert.ok(!(k in p), p.id + " leaks " + k);
    assert.deepEqual((await c.get("/api/public/ships")).json.ships, [], "no ships before the feed runs");
    const wmt = await c.get("/company/WMT"); assert.equal(wmt.status, 200); assert.match(wmt.text, /Walmart/); assert.ok(!/name="robots"/.test(wmt.text), "a company on the map is indexed");
    assert.ok(!/Good for shippers|Faster and cheaper ocean freight/.test(wmt.text), "no read and no tie note on the public page");
    assert.equal((await c.get("/company/wmt")).status, 301);
    assert.equal((await c.get("/company/NOPE123")).status, 404);
    assert.equal((await c.get("/companies")).status, 200); assert.match((await c.get("/companies/w")).text, /Companies starting with W/);
    assert.equal((await c.get("/_shell")).status, 404);
    for (const p of ["/about", "/changelog"]) assert.equal((await c.get(p)).status, 200, p);
  } finally { s.close(); }
});
