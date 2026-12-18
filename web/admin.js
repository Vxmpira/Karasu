/* Karasu admin page. Talks to /api/admin on the server. In the preview build it runs on sample data so the layout can be reviewed. */
(function () {
  "use strict";
  var root = document.querySelector("[data-admin]"); if (!root) return;
  var PREVIEW = !!window.KARASU_PREVIEW;
  var $ = function (s, r) { return (r || root).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || root).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var fmt = function (n) { return Number(n || 0).toLocaleString("en-US"); };
  function day(ms) { if (!ms) return "Never"; var d = new Date(ms), n = d.getDate(), o = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"; return d.toLocaleDateString("en-US", { month: "short" }) + " " + n + o + ", " + d.getFullYear(); }
  function ago(ms) { if (!ms) return "Never"; var s = (Date.now() - ms) / 1000; return s < 5400 ? "Within the hour" : s < 86400 ? Math.round(s / 3600) + " hours ago" : s < 172800 ? "Yesterday" : s < 30 * 86400 ? Math.round(s / 86400) + " days ago" : day(ms); }
  function span(sec) { return sec < 3600 ? Math.round(sec / 60) + " minutes" : sec < 172800 ? Math.round(sec / 3600) + " hours" : Math.round(sec / 86400) + " days"; }

  /* ---------- sample data for the preview build */
  var H = 3600000, D = 86400000, now = Date.now();
  var demo = { in: false,
    users: [{ id: "a1", email: "dana.reyes@example.com", name: "Dana Reyes", plan: "paid", created: now - 6 * D, seen: now - 2 * H, sessions: 2, watching: 9 }, { id: "a2", email: "m.okafor@example.com", name: "M. Okafor", plan: "free", created: now - 3 * D, seen: now - 20 * H, sessions: 1, watching: 4 },
      { id: "a3", email: "lee.tran@example.com", name: "", plan: "free", created: now - 2 * D, seen: now - 2 * D, sessions: 1, watching: 0 }, { id: "a4", email: "sam@example.com", name: "Sam Whitfield", plan: "free", created: now - 19 * D, seen: now - 11 * D, sessions: 0, watching: 2 }],
    messages: [{ id: "m1", at: new Date(now - 5 * H).toISOString(), name: "Dana Reyes", email: "dana.reyes@example.com", topic: "A source to add", message: "The Port of Virginia publishes monthly container counts. It would sit well next to Savannah on the map.", account: "dana.reyes@example.com", handled: null },
      { id: "m2", at: new Date(now - 2 * D).toISOString(), name: "Sam Whitfield", email: "sam@example.com", topic: "Billing", message: "When does the paid plan open, and will there be a yearly price?", account: "sam@example.com", handled: new Date(now - D).toISOString() }],
    feeds: [{ id: "cftc", name: "CFTC Commitments of Traders", what: "Funds' long and short positions in each futures contract, weekly", env: "", on: true, everyHours: 6, at: now - 2 * 3.6e6, ok: true, error: "", note: "", readings: 5 },
      { id: "usaspending", name: "USAspending.gov", what: "Federal contract dollars by company over the last twelve months", env: "", on: true, everyHours: 24, at: now - 9 * 3.6e6, ok: false, error: "api.usaspending.gov answered 503.", note: "", readings: 12 },
      { id: "eia", name: "US Energy Information Administration", what: "Oil and gas inventories, refinery runs and output, weekly", env: "EIA_API_KEY", on: false, everyHours: 3, at: null, ok: null, error: "", note: "", readings: 0 },
      { id: "fred", name: "FRED (St. Louis Fed)", what: "Rates, the dollar, jobs and inflation", env: "FRED_API_KEY", on: false, everyHours: 6, at: null, ok: null, error: "", note: "", readings: 0 }],
    reader: { on: true, missing: [], room: "deep-logic", hours: 6, busy: null, desks: [
      { id: "energy", name: "Energy", figures: 9, read: { label: "Sample read", tone: "flat", text: "A sample. On the live site Crown writes this from the desk's figures.", when: "Nov 30th, 2:10 PM ET", at: now - 3.6e6 }, last: { at: now - 3.6e6, ok: true, reason: "Published." }, paused: false, busy: false },
      { id: "goods", name: "Goods", figures: 0, read: null, last: null, paused: false, busy: false },
      { id: "livestock", name: "Livestock", figures: 6, read: null, last: { at: now - 2 * 3.6e6, ok: false, reason: "It used numbers that are not in the figures: 12. Every number has to appear in the figures exactly as written." }, paused: false, busy: false },
      { id: "macro", name: "Macro", figures: 14, read: null, last: null, paused: false, busy: false }] },
    keys: [{ id: "aisstream", name: "aisstream.io", feeds: "Live ship positions", env: "AISSTREAM_API_KEY", status: "wired", set: false }, { id: "sec", name: "SEC EDGAR", feeds: "Listed companies and filings", env: "SEC_USER_AGENT", status: "wired", set: false },
      { id: "fred", name: "FRED (St. Louis Fed)", feeds: "Rates, inflation and jobs", env: "FRED_API_KEY", status: "wired", set: false, signup: "https://fredaccount.stlouisfed.org/apikeys" }, { id: "eia", name: "EIA", feeds: "Oil and gas inventories", env: "EIA_API_KEY", status: "wired", set: false, signup: "https://www.eia.gov/opendata/register.php" }, { id: "nass", name: "USDA NASS Quick Stats", feeds: "Livestock and crop reports", env: "NASS_API_KEY", status: "planned", set: false, signup: "https://quickstats.nass.usda.gov/api" }] };
  function fake(method, url, body) {
    var ok = function (d) { return Promise.resolve({ ok: true, status: 200, data: d }); }, no = function (s, e) { return Promise.resolve({ ok: false, status: s, data: { error: e } }); };
    if (url === "/session") return ok({ enabled: true, signedIn: demo.in });
    if (url === "/login") { if (!String(body.token || "").trim()) return no(401, "Type a token to continue."); demo.in = true; return ok({ ok: true }); }
    if (url === "/logout") { demo.in = false; return ok({ ok: true }); }
    if (!demo.in) return no(401, "Sign in as the owner first.");
    var st = window.KARASU_STATS || { points: 97, live: 46, tickers: 62, sources: 25, latest: null };
    if (url === "/overview") return ok({ accounts: { total: 4, paid: 1, free: 3, new7: 3, seen7: 3 }, messages: { total: 2, open: demo.messages.filter(function (m) { return !m.handled; }).length },
      watching: { tickers: [["PLTR", 3], ["/BZ", 2], ["HII", 2], ["TSN", 1]], points: [["suez", 3], ["la", 2], ["ne", 1]], ships: [] }, ships: { live: false, reason: "no key", tracked: 0, messages: 0, lastAt: null }, keys: { set: 0, total: 28 },
      pricing: { PRICE_MONTHLY: false, PRICE_YEARLY: false, CHECKOUT_LINK_MONTHLY: false, CHECKOUT_LINK_YEARLY: false }, data: st, server: { uptime: 3 * 86400 + 4000, node: "v22", memoryMb: 96 } });
    if (url === "/users") return ok({ users: demo.users });
    var m = /^\/users\/(\w+)\/(plan|signout)$/.exec(url);
    if (m) { var u = demo.users.filter(function (x) { return x.id === m[1]; })[0]; if (m[2] === "plan") u.plan = body.plan; else u.sessions = 0; return ok({ user: u }); }
    if (url === "/messages" && method === "GET") return ok({ messages: demo.messages });
    m = /^\/messages\/(\w+)$/.exec(url);
    if (m) { var g = demo.messages.filter(function (x) { return x.id === m[1]; })[0]; g.handled = body.handled ? new Date().toISOString() : null; return ok({ ok: true, handled: g.handled }); }
    if (url === "/drafts" && method === "GET") return ok({ minPct: 5, pending: demo.drafts || (demo.drafts = [{ key: "a1b2c3d4e5f6", desk: "energy", sourceName: "EIA", draft: "US crude stocks at 421.3 million barrels, down 5.4% on the week", change: "down 5.4% on the week", period: "Week to Dec 11th", at: Date.now() }]), approved: [] });
    m = /^\/drafts\/(\w+)$/.exec(url); if (m) { demo.drafts = (demo.drafts || []).filter(function (x) { return x.key !== m[1]; }); return ok({ ok: true }); }
    if (url === "/keys") return ok({ keys: demo.keys, ships: { live: false, reason: "no key" }, feeds: demo.feeds, reader: demo.reader, mail: { on: true, missing: [], last: null }, backups: { on: true, keepDays: 30, days: 12, newest: "2026-12-01", oldest: "2026-11-20", last: null, error: null, where: "data/backups on this server" }, alerts: { on: false, missing: "ALERT_WEBHOOK_URL", sent: 0, last: null, open: [] } });
    m = /^\/reader\/(\w+)\/(run|pull)$/.exec(url);
    if (m) { var dk = demo.reader.desks.filter(function (x) { return x.id === m[1]; })[0]; if (m[2] === "pull") { dk.read = null; dk.paused = true; dk.last = { at: Date.now(), ok: false, reason: "Pulled by the owner. It stays down until Write now is pressed." }; return ok({ desk: dk, reader: demo.reader }); } dk.paused = false; dk.last = { at: Date.now(), ok: true, reason: "Published." }; dk.read = { label: "Sample read", tone: "flat", text: "A sample. On the live site Crown writes this from the desk's figures.", when: "just now", at: Date.now() }; return ok({ started: true, reader: demo.reader }); }
    m = /^\/feeds\/(\w+)\/run$/.exec(url);
    if (m) { var fd = demo.feeds.filter(function (x) { return x.id === m[1]; })[0]; fd.at = Date.now(); fd.ok = true; fd.error = ""; return ok({ feed: fd }); }
    return no(404, "Unknown route.");
  }
  function api(method, url, body) {
    if (PREVIEW) return fake(method, url, body || {});
    return fetch("/api/admin" + url, { method: method, credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); })
      .catch(function () { return { ok: false, status: 0, data: { error: "The server could not be reached." } }; });
  }

  /* ---------- views */
  var tab = "overview", cache = {}, filter = { q: "", plan: "all", open: true };
  function status(text, kind) { var m = $('[data-adm="status"]'); m.textContent = text || ""; m.className = "msg" + (kind ? " " + kind : ""); }
  function gate(on) { $('[data-adm="gate"]').hidden = on; $('[data-adm="app"]').hidden = !on; if (PREVIEW) $('[data-adm="previewnote"]').hidden = false; }
  function load(name) {
    var url = { overview: "/overview", accounts: "/users", messages: "/messages", drafts: "/drafts", keys: "/keys" }[name];
    return api("GET", url).then(function (r) { if (r.status === 401) { gate(false); return; } if (!r.ok) { status(r.data.error, "err"); return; } cache[name] = r.data; draw(); });
  }
  function show(name) { tab = name; status(""); $$("[data-adm-tab]").forEach(function (b) { b.setAttribute("aria-selected", b.dataset.admTab === name ? "true" : "false"); }); $$("[data-adm-view]").forEach(function (v) { v.hidden = v.dataset.admView !== name; }); draw(); load(name); }
  /* The ship feed in plain words. It has three states and the terminal only ever draws real positions:
       live: positions are arriving. held: the feed dropped and customers see the last real positions with their time.
       off: nothing recent enough, so customers see no ships. */
  function clockAt(ms) { var d = new Date(ms), t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); return d.toDateString() === new Date().toDateString() ? t : d.toLocaleDateString("en-US", { month: "short", day: "numeric" }) + ", " + t; }
  function shipLine(s, full) {
    var drops = s.drops24 ? " It has dropped " + s.drops24 + (s.drops24 === 1 ? " time" : " times") + " in the last 24 hours." : "";
    if (s.reason === "no key") return '<span class="st-no">Off</span> ' + (full ? "The terminal shows no ships until AISSTREAM_API_KEY is set." : "It needs its key on the server.");
    if (s.live) return '<span class="st-ok">Live</span> ' + (full ? "Positions are arriving. " + fmt(s.tracked) + " ships tracked." + drops : fmt(s.tracked) + " ships tracked");
    var why = s.why ? s.why.charAt(0).toUpperCase() + s.why.slice(1) + "." : s.reason ? s.reason.charAt(0).toUpperCase() + s.reason.slice(1) + "." : "";
    var retry = s.retryAt ? " Trying again " + (s.retryAt - Date.now() < 15000 ? "now" : "in " + Math.max(1, Math.round((s.retryAt - Date.now()) / 1000)) + " seconds") + "." : "";
    var hold = s.holdMinutes >= 120 ? Math.round(s.holdMinutes / 60) + " hours" : s.holdMinutes + " minutes";
    var seen = s.view === "held" ? " Customers see every ship where it last reported, up to " + clockAt(s.lastAt) + ", drawn dimmer and marked as last known" + (s.holdMinutes ? ". A ship is removed " + hold + " after its last position" : "") + "."
      : " Customers see no ships until it returns" + (s.lastAt ? ". The last position arrived " + clockAt(s.lastAt) : "") + ".";
    if (!full) return '<span class="st-no">' + (s.view === "held" ? "Reconnecting" : "Off") + "</span> " + esc(s.view === "held" ? "Ships held where they last reported, " + clockAt(s.lastAt) : why || "Reconnecting");
    return '<span class="st-no">' + (s.view === "held" ? "Reconnecting" : "Off") + "</span> " + esc(why + retry + seen + drops) +
      '<br><span style="display:block;margin-top:8px;opacity:.75">The positions come from aisstream.io, a free service with no uptime promise. Karasu reconnects on its own and never fills a gap with made-up ships.</span>';
  }
  function agoShort(ms) { if (!ms) return "never"; var m = (Date.now() - ms) / 60000; return m < 2 ? "just now" : m < 90 ? Math.round(m) + " minutes ago" : m < 2880 ? Math.round(m / 60) + " hours ago" : Math.round(m / 1440) + " days ago"; }
  var yes = '<span class="st-ok">Set</span>', nope = '<span class="st-no">Missing</span>';
  /* the reader: Crown writes each desk's read and approves it. This table shows what is published, why a draft was not, and lets the owner write or pull one */
  /* outgoing mail: on or off, and whether the last message went out */
  function mailHTML(m) {
    if (!m) return "";
    return '<h3 class="adm-h">Mail</h3><p class="fine" style="max-width:80ch;margin-top:0">' + (m.on ? "On. Karasu can send the links that confirm an address and reset a password." + (m.last ? (m.last.ok ? " The last message went out " + agoShort(m.last.at) + "." : ' <span class="st-no">Last send failed</span>' + esc(m.last.reason) + ", " + agoShort(m.last.at) + ".") : " Nothing has been sent since the last restart.") : "Off. Missing in .env on the server: " + esc(m.missing.join(", ")) + ". Until it is on, the forgot-password page tells people to write in.") + "</p>";
  }
  /* Backups and alerts: the two things that look after the service when nobody is watching it. */
  function safetyHTML(b, a) {
    if (!b && !a) return "";
    var h = "";
    if (b) h += '<h3 class="adm-h">Backups</h3><p class="fine" style="max-width:80ch;margin-top:0">' +
      (b.error ? '<span class="st-no">Last run failed</span>' + esc(b.error.text) + ". " : b.days ? '<span class="st-ok">On</span>' : '<span class="st-no">None yet</span>') +
      (b.days ? "Accounts and contact messages are copied once a day. " + b.days + (b.days === 1 ? " day is" : " days are") + " on hand, newest " + esc(b.newest) + ", kept for " + b.keepDays + " days." : "The first copy is made within a minute of the server starting, once there is an account to copy.") +
      " The copies live in " + esc(b.where) + ", on the same disk as the originals, so they do not cover losing the machine. Turn on EBS snapshots in AWS for a copy off the box.</p>" +
      '<p style="margin-top:12px"><button type="button" class="btn" data-adm-do="backup">Back up now</button></p>';
    if (a) h += '<h3 class="adm-h">Alerts</h3><p class="fine" style="max-width:80ch;margin-top:0">' +
      (a.on ? '<span class="st-ok">On</span>A message goes to your Discord channel when a feed, the ship feed, mail, Stripe, the backup or disk space fails, and again when it comes back. Nothing is posted while everything works.' +
        (a.open && a.open.length ? " Reported as down right now: " + a.open.length + "." : "") + (a.last ? (a.last.ok ? " Last message " + agoShort(a.last.at) + "." : ' <span class="st-no">Last message failed</span>' + esc(a.last.reason) + ".") : "")
        : '<span class="st-no">Off</span>' + (a.missing === "ALERT_WEBHOOK_URL" ? "Add ALERT_WEBHOOK_URL to .env on the server: the webhook address of the Discord channel the alerts should go to. In Discord: the channel's settings, Integrations, Webhooks, New Webhook, Copy Webhook URL." : esc(a.missing) + ".")) + "</p>" +
      (a.on ? '<p style="margin-top:12px"><button type="button" class="btn" data-adm-do="alert-test">Send a test message</button></p>' : "");
    return h;
  }
  /* Listings outside the US: weekly from OpenFIGI. Free; the key only makes a run faster. */
  function stocksHTML(k) {
    if (!k) return "";
    return '<h3 class="adm-h">Stock prices</h3><p class="fine" style="max-width:80ch;margin-top:0">' +
      (!k.key ? '<span class="st-no">Off</span>Add the FMP key to PRICES_API_KEY in .env (the same key as FMP_KEY in Korvus) and restart.' :
        (k.error ? '<span class="st-no">Problem</span>' + esc(k.error) + " " : k.lastOk ? '<span class="st-ok">On</span>' : '<span class="st-ok">Ready</span>') +
        (k.lastOk ? "Last answer from FMP " + agoShort(k.lastOk) + ". " + k.held.toLocaleString("en-US") + " tickers held, " + k.callsLastMinute + " calls to FMP in the last minute. " : "FMP is asked the first time someone opens a company page. ") +
        (k.batch ? "" : "This FMP plan has no batch quotes, so each ticker is its own call. ")) +
      " Prices are kept a minute while the market is open and fifteen minutes while it is shut.</p>";
  }
  function flightsHTML(f) {
    if (!f) return "";
    return '<h3 class="adm-h">Cargo flights</h3><p class="fine" style="max-width:80ch;margin-top:0">' +
      (!f.on ? '<span class="st-no">Off</span>FLIGHTS=off is set in .env. Remove it and restart to show cargo flights.' :
        (f.error ? '<span class="st-no">Problem</span>' + esc(f.error) + " " : f.lastOk ? '<span class="st-ok">On</span>' : '<span class="st-ok">Starting</span>') +
        (f.lastOk ? f.planes.toLocaleString("en-US") + " cargo planes in the air, from " + f.typesHeard + " of " + f.types.length + " aircraft types. Last answer from adsb.lol " + agoShort(f.lastOk) + ". " : "The first answers from adsb.lol come in about a minute after the server starts. ") +
        f.callsToday.toLocaleString("en-US") + " of " + f.perDay.toLocaleString("en-US") + " requests used in the last 24 hours. Each aircraft type refreshes about every " + f.cycleMin + " minutes" +
        (f.key ? ", using the key in ADSB_LOL_KEY." : ". A free key from adsb.lol in ADSB_LOL_KEY makes that about twice as often.")) +
      " Free, from adsb.lol, credited on the map as its license asks.</p>";
  }
  function vesselsHTML(v) {
    if (!v) return "";
    return '<h3 class="adm-h">Ship registry</h3><p class="fine" style="max-width:80ch;margin-top:0">' +
      (!v.on ? '<span class="st-no">Off</span>Add the VesselFinder key to VESSEL_API_KEY in .env and restart to switch it on. ' :
        (v.error ? '<span class="st-no">Problem</span>' + esc(v.error) + " " : '<span class="st-ok">On</span>') +
        v.usedToday.toLocaleString("en-US") + " of " + v.perDay.toLocaleString("en-US") + " lookups used in the last 24 hours (VESSEL_PER_DAY), about " + v.creditsToday.toLocaleString("en-US") + " credits. " +
        (v.lastOk ? "Last answer from VesselFinder " + agoShort(v.lastOk) + ". " : "")) +
      v.kept.toLocaleString("en-US") + " ships on file" + (v.notFound ? ", " + v.notFound.toLocaleString("en-US") + " with no record" : "") + ". Shown to paid members only, as VesselFinder's terms ask. Each new ship costs 3 credits; ships on file cost nothing.</p>";
  }
  function listingsHTML(l) {
    if (!l) return "";
    var got = l.markets.filter(function (m) { return m.companies; }), total = got.reduce(function (n, m) { return n + m.companies; }, 0);
    return '<h3 class="adm-h">Listings outside the US</h3><p class="fine" style="max-width:80ch;margin-top:0">' +
      (l.running ? '<span class="st-ok">Running</span>' : l.error ? '<span class="st-no">Last run had a problem</span>' + esc(l.error) + " " : got.length ? '<span class="st-ok">On</span>' : '<span class="st-no">None yet</span>') +
      (got.length ? total.toLocaleString("en-US") + " companies across " + got.length + " of " + l.markets.length + " markets." + (l.runAt ? " Last run " + agoShort(l.runAt) + "." : "") : "The first run starts a couple of minutes after the server starts and saves each market as it finishes.") +
      " Refreshed once a week from OpenFIGI. " + (l.key ? "Running with the key in LISTINGS_API_KEY." : "Running without a key, which is slower. A free key from openfigi.com in LISTINGS_API_KEY makes a run about four times faster.") +
      (l.skipped && l.skipped.length ? " Skipped: " + esc(l.skipped.join("; ")) + "." : "") +
      (l.markets.some(function (m) { return m.partial; }) ? " Some markets reached OpenFIGI's limit of 15,000 and are not complete." : "") + "</p>";
  }
  function readerHTML(rd) {
    if (!rd) return "";
    var last = function (x) { return x.busy ? "Writing now" : !x.last ? "Not tried yet" : (x.last.ok ? '<span class="st-ok">Published</span>' : '<span class="st-no">Not published</span>' + esc(x.last.reason)) + ' <span class="s">' + agoShort(x.last.at) + "</span>"; };
    return '<h3 class="adm-h">The reader</h3><p class="fine" style="max-width:80ch;margin-top:0">' + (rd.on ? "On. Crown" + (rd.room ? " (room " + esc(rd.room) + ")" : "") + " writes each desk's read from its live figures, then approves it. A desk is written again when its figures change, at most every " + rd.hours + " hours, and once a day otherwise." : "Off. Missing in .env on the server: " + esc(rd.missing.join(", ")) + ".") + "</p>" +
      '<div class="scroller"><table><thead><tr><th>Desk</th><th>Live figures</th><th>Published read</th><th>Last attempt</th><th></th></tr></thead><tbody>' +
      rd.desks.map(function (x) { return "<tr><td><b>" + esc(x.name) + "</b></td><td>" + x.figures + "</td><td>" + (x.read ? "<b>" + esc(x.read.label) + "</b><br>" + esc(x.read.text) + '<br><span class="s">' + esc(x.read.when) + "</span>" : x.paused ? "Pulled" : "None") + "</td><td>" + last(x) + '</td><td><div class="adm-row-act" style="flex-wrap:nowrap">' + (rd.on && x.figures >= 2 ? '<button class="btn sm" type="button" data-adm-read="' + esc(x.id) + '">Write now</button>' : "") + (x.read ? '<button class="btn sm" type="button" data-adm-pull="' + esc(x.id) + '">Pull</button>' : "") + "</div></td></tr>"; }).join("") +
      '</tbody></table></div><p class="fine" style="max-width:80ch">No draft is shown to anyone unless every number in it is in the desk\'s figures, it gives no advice, and Crown approves it on a second pass. A draft that fails is asked for once more with the reason. Pull takes a read down and keeps that desk quiet until Write now is pressed. A desk needs two live figures before it can be written.</p>';
  }
  function tile(v, label, note) { return "<div><b>" + esc(v) + "</b><span>" + esc(label) + "</span>" + (note ? "<small>" + esc(note) + "</small>" : "") + "</div>"; }
  function topList(rows, empty) { return rows && rows.length ? '<ol class="adm-top5">' + rows.map(function (r) { return "<li><span>" + esc(r[0]) + "</span><b>" + r[1] + "</b></li>"; }).join("") + "</ol>" : '<p class="adm-none">' + empty + "</p>"; }
  function draw() {
    var v = $('[data-adm-view="' + tab + '"]'), d = cache[tab]; if (!d) { v.innerHTML = '<p class="adm-none">Loading.</p>'; return; }
    if (tab === "overview") {
      var a = d.accounts, s = d.ships, p = d.pricing, priced = p.PRICE_MONTHLY && p.CHECKOUT_LINK_MONTHLY;
      v.innerHTML = '<div class="tiles">' + tile(fmt(a.total), "accounts", a.new7 + " new in the last week") + tile(fmt(a.paid), "on the paid plan", a.free + " on free") + tile(fmt(a.seen7), "active this week", "signed in within seven days") + tile(fmt(d.messages.open), "messages waiting", d.messages.total + " in all") + "</div>" +
        '<div class="adm-grid">' +
        '<div class="adm-card"><h3>What people watch</h3><p class="adm-sub">Tickers on the most watchlists</p>' + topList(d.watching.tickers, "No one is watching a ticker yet.") + '<p class="adm-sub" style="margin-top:16px">Data points</p>' + topList(d.watching.points, "No one is watching a data point yet.") + "</div>" +
        '<div class="adm-card"><h3>Feeds</h3><dl class="kv"><dt>Ship feed</dt><dd>' + shipLine(s, false) + "</dd><dt>API keys</dt><dd>" + d.keys.set + " of " + d.keys.total + " set</dd><dt>Paid plan</dt><dd>" + (priced ? '<span class="st-ok">Open</span> Price and checkout link are set.' : '<span class="st-no">Closed</span> Set a price and a checkout link to open it.') + '</dd></dl><p style="margin-top:6px"><button class="btn sm" type="button" data-adm-tab="keys">See keys and feeds</button></p></div>' +
        '<div class="adm-card"><h3>On the map</h3><dl class="kv"><dt>Data points shown</dt><dd>' + fmt(d.data.live) + "</dd><dt>Tickers tied</dt><dd>" + fmt(d.data.tickers) + "</dd><dt>Sources</dt><dd>" + fmt(d.data.sources) + "</dd><dt>Newest entry</dt><dd>" + (d.data.latest ? esc(d.data.latest.when) + ". " + esc(d.data.latest.text) : "None") + '</dd></dl><h3 style="margin-top:20px">Server</h3><dl class="kv"><dt>Up for</dt><dd>' + span(d.server.uptime) + "</dd><dt>Memory</dt><dd>" + d.server.memoryMb + " MB</dd><dt>Node</dt><dd>" + esc(d.server.node) + "</dd></dl></div></div>";
    } else if (tab === "accounts") {
      var q = filter.q.toLowerCase(), list = d.users.filter(function (u) { return (filter.plan === "all" || u.plan === filter.plan) && (!q || u.email.indexOf(q) >= 0 || (u.name || "").toLowerCase().indexOf(q) >= 0); });
      v.innerHTML = '<div class="adm-tools"><input type="search" data-adm="q" placeholder="Find by email or name" aria-label="Find an account" value="' + esc(filter.q) + '"><div class="adm-seg">' + [["all", "All"], ["paid", "Paid"], ["free", "Free"]].map(function (f) { return '<button type="button" data-adm-plan="' + f[0] + '" aria-pressed="' + (filter.plan === f[0]) + '">' + f[1] + "</button>"; }).join("") + '</div><span class="adm-count">' + list.length + " of " + d.users.length + "</span></div>" +
        (list.length ? '<div class="scroller"><table><thead><tr><th>Account</th><th>Plan</th><th>Joined</th><th>Last seen</th><th>Watching</th><th></th></tr></thead><tbody>' + list.map(function (u) {
          return "<tr><td><b>" + esc(u.email) + "</b>" + (u.name ? "<br><span class=\"adm-dim\">" + esc(u.name) + "</span>" : "") + '</td><td><span class="pill ' + (u.plan === "paid" ? "paid" : "free") + '">' + (u.plan === "paid" ? "Paid" : "Free") + "</span>" + (u.owner ? ' <span class="pill paid">Owner</span>' : "") + "</td><td>" + day(u.created) + "</td><td>" + ago(u.seen) + '<br><span class="adm-dim">' + (u.sessions ? u.sessions + (u.sessions === 1 ? " device signed in" : " devices signed in") : "Signed out everywhere") + "</span></td><td>" + (u.watching ? u.watching + (u.watching === 1 ? " item" : " items") : "Nothing yet") +
            '</td><td class="adm-row-act">' + (u.owner ? "" : '<button class="btn sm" type="button" data-adm-plan-set="' + esc(u.id) + '" data-plan="' + (u.plan === "paid" ? "free" : "paid") + '">' + (u.plan === "paid" ? "Move to free" : "Move to paid") + "</button>") + (u.sessions ? '<button class="btn sm" type="button" data-adm-out="' + esc(u.id) + '">Sign out</button>' : "") + "</td></tr>";
        }).join("") + "</tbody></table></div>" : '<p class="adm-none">' + (d.users.length ? "No account matches that." : "No accounts yet. The first sign-up will show here.") + "</p>") +
        '<p class="fine" style="max-width:80ch">Moving an account to paid takes effect the next time that person loads the terminal. Passwords are never shown here: only salted hashes exist on the server.</p>';
    } else if (tab === "drafts") {
      /* new map entries drafted from big moves in the feeds. Nothing is on the map until it is approved here. */
      var dr = d.pending || [], ap = d.approved || [];
      v.innerHTML = '<p class="fine" style="max-width:80ch;margin-top:0">Every half hour Karasu checks the feeds for a move of ' + esc(d.minPct || 5) + '% or more and drafts an entry from the figure itself. Approve it as written, or change the words first. Approved entries go on the map feed, the front page and the weekly email. They carry no read.</p>' +
        '<div class="adm-tools"><button type="button" class="btn sm" data-adm-do="draft-scan">Check the feeds now</button></div>' +
        (dr.length ? '<ul class="adm-msgs">' + dr.map(function (x) {
          return '<li><div class="adm-msg-head"><b>' + esc(x.sourceName || x.source) + " · " + esc(x.desk) + "</b><span>" + esc(x.period || "") + '</span></div><textarea rows="2" maxlength="200" data-draft-text="' + esc(x.key) + '" style="margin:8px 0">' + esc(x.draft) + '</textarea><div class="adm-acts"><button type="button" class="btn sm" data-adm-draft="' + esc(x.key) + '" data-act="approve">Approve</button> <button type="button" class="btn sm" data-adm-draft="' + esc(x.key) + '" data-act="reject">Reject</button></div></li>';
        }).join("") + "</ul>" : '<p class="adm-none">No drafts waiting.</p>') +
        (ap.length ? '<h3 class="adm-h">On the map</h3><ul class="adm-msgs">' + ap.map(function (x) { return '<li class="done"><div class="adm-msg-head"><b>' + esc(x.when) + " · " + esc(x.desk) + '</b><span><button type="button" class="btn sm" data-adm-draft="' + esc(x.key) + '" data-act="remove">Take down</button></span></div><p>' + esc(x.text) + "</p></li>"; }).join("") + "</ul>" : "");
    } else if (tab === "messages") {
      var ms = d.messages.filter(function (m) { return !filter.open || !m.handled; }), waiting = d.messages.filter(function (m) { return !m.handled; }).length;
      v.innerHTML = '<div class="adm-tools"><div class="adm-seg"><button type="button" data-adm-open="1" aria-pressed="' + filter.open + '">Waiting (' + waiting + ')</button><button type="button" data-adm-open="0" aria-pressed="' + !filter.open + '">All (' + d.messages.length + ")</button></div></div>" +
        (ms.length ? '<ul class="adm-msgs">' + ms.map(function (m) {
          return '<li class="' + (m.handled ? "done" : "") + '"><div class="adm-msg-head"><b>' + esc(m.topic || "Message") + "</b><span>" + day(Date.parse(m.at)) + "</span></div><p>" + esc(m.message) + '</p><div class="adm-msg-foot"><span>' + esc(m.name || "No name") + " · " + esc(m.email) + (m.account ? " · has an account" : "") + '</span><span class="adm-row-act"><a class="btn sm" href="mailto:' + encodeURIComponent(m.email).replace(/%40/g, "@") + "?subject=" + encodeURIComponent("Re: " + (m.topic || "your message to Karasu")) + '">Reply by email</a><button class="btn sm" type="button" data-adm-done="' + esc(m.id) + '" data-to="' + (m.handled ? "0" : "1") + '">' + (m.handled ? "Mark as waiting" : "Mark handled") + "</button></span></div></li>";
        }).join("") + "</ul>" : '<p class="adm-none">' + (filter.open ? "Nothing waiting. The crow approves." : "No messages yet.") + "</p>");
    } else {
      var feeds = d.feeds || [], built = d.keys.filter(function (k) { return k.status === "wired"; }), later = d.keys.filter(function (k) { return k.status !== "wired"; });
      var keyRow = function (k) { return "<tr><td><b>" + esc(k.name) + "</b></td><td>" + esc(k.feeds) + '</td><td class="s">' + esc(k.env) + "</td><td>" + (k.set ? yes : nope) + (!k.set && k.signup ? ' <a class="adm-link" href="' + esc(k.signup) + '" target="_blank" rel="noopener">Get the key</a>' : "") + "</td></tr>"; };
      var feedState = function (f) { return !f.on ? '<span class="st-no">Off</span> Needs ' + esc(f.env) + " in .env" : f.running ? '<span class="st-ok">Running</span>' : f.ok ? '<span class="st-ok">Working</span> ' + f.readings + " readings, " + agoShort(f.at) + (f.key2 ? '<br><span class="adm-dim">' + (f.key2Set ? "Paid accounts get the live board, free accounts the delayed one." : "Delayed board for everyone. " + esc(f.key2) + " in .env adds live prices for paid accounts.") + "</span>" : "") + (f.note ? '<br><span class="adm-dim">' + esc(f.note) + "</span>" : "") + (f.opt && !f.optSet ? '<br><span class="adm-dim">Works without a key. ' + esc(f.opt) + " raises its daily limit.</span>" : "") : f.ok === false ? '<span class="st-no">Failed</span> ' + esc(f.error) + (f.readings ? '<br><span class="adm-dim">Still showing the last good readings from ' + agoShort(f.at) + ".</span>" : "") : '<span class="adm-dim">Waiting for its first run</span>'; };
      v.innerHTML = '<div class="adm-card" style="margin-bottom:20px"><h3>Ship feed</h3><p>' + shipLine(d.ships, true) + "</p></div>" +
        '<h3 class="adm-h">Data feeds</h3><div class="scroller"><table><thead><tr><th>Feed</th><th>What it reads</th><th>Checks</th><th>State</th><th></th></tr></thead><tbody>' +
        feeds.map(function (f) { return "<tr><td><b>" + esc(f.name) + "</b></td><td>" + esc(f.what) + "</td><td>Every " + (f.everyHours >= 24 ? "day" : f.everyHours * 60 < 1 ? Math.round(f.everyHours * 3600) + " seconds" : f.everyHours < 1 ? (Math.round(f.everyHours * 60) === 1 ? "minute" : Math.round(f.everyHours * 60) + " minutes") : f.everyHours + " hours") + "</td><td>" + feedState(f) + '</td><td class="adm-row-act">' + (f.on ? '<button class="btn sm" type="button" data-adm-feed="' + esc(f.id) + '">Run now</button>' : "") + "</td></tr>"; }).join("") +
        '</tbody></table></div><p class="fine" style="max-width:80ch">A feed with no key needed starts on its own. A feed that needs a key turns on once the key is in .env and the service has restarted. Run now checks a feed without waiting for its timer.</p>' +
        readerHTML(d.reader) + mailHTML(d.mail) + safetyHTML(d.backups, d.alerts) + listingsHTML(d.listings) + stocksHTML(d.stocks) + flightsHTML(d.flights) + vesselsHTML(d.vessels) +
        '<h3 class="adm-h">Keys for what is built</h3><div class="scroller"><table><thead><tr><th>Service</th><th>What it feeds</th><th>Line in .env</th><th>Status</th></tr></thead><tbody>' + built.map(keyRow).join("") + "</tbody></table></div>" +
        '<h3 class="adm-h">Keys for what comes next</h3><div class="scroller"><table><thead><tr><th>Service</th><th>What it feeds</th><th>Line in .env</th><th>Status</th></tr></thead><tbody>' + later.map(keyRow).join("") + "</tbody></table></div>" +
        '<p class="fine" style="max-width:80ch">Keys live in .env on the server and nowhere else. This page reports whether each line is filled in. It never shows a value. After changing .env, restart the service: sudo systemctl restart karasu</p>';
    }
  }

  /* ---------- events */
  root.addEventListener("submit", function (e) {
    var f = e.target.closest("[data-adm-form]"); if (!f) return; e.preventDefault();
    var m = $(".msg", f), b = $("button[type=submit]", f); m.textContent = ""; b.disabled = true;
    api("POST", "/login", { token: f.elements.token.value }).then(function (r) { b.disabled = false; f.elements.token.value = ""; if (!r.ok) { m.textContent = r.data.error || "That did not work."; m.className = "msg err"; return; } gate(true); show("overview"); });
  });
  root.addEventListener("input", function (e) { if (e.target.matches('[data-adm="q"]')) { filter.q = e.target.value; var pos = e.target.selectionStart; draw(); var i = $('[data-adm="q"]'); i.focus(); try { i.setSelectionRange(pos, pos); } catch (x) { /* some browsers refuse on type=search */ } } });
  root.addEventListener("click", function (e) {
    var t = e.target.closest("button, a"); if (!t) return; var d = t.dataset;
    if (d.admTab) return show(d.admTab);
    if (d.admDo === "refresh") { status("Refreshed.", "ok"); return load(tab); }
    if (d.admDo === "backup") { t.disabled = true; return api("POST", "/backup", {}).then(function (r) { if (!r.ok) status(r.data.error, "err"); else status(r.data.made.length ? "Backed up: " + r.data.made.map(function (m) { return m.rows + (m.name === "store" ? " account" : " message") + (m.rows === 1 ? "" : "s"); }).join(", ") + "." : "Nothing to copy yet.", "ok"); load("keys"); }); }
    if (d.admDo === "alert-test") { t.disabled = true; return api("POST", "/alerts/test", {}).then(function (r) { if (!r.ok) status(r.data.error, "err"); else status("Sent. Check the Discord channel.", "ok"); load("keys"); }); }
    if (d.admDo === "signout") return api("POST", "/logout", {}).then(function () { cache = {}; gate(false); });
    if (d.admPlan) { filter.plan = d.admPlan; return draw(); }
    if (d.admOpen) { filter.open = d.admOpen === "1"; return draw(); }
    if (d.admPlanSet) {
      if (d.armed !== "1") { d.armed = "1"; t.textContent = "Confirm: " + (d.plan === "paid" ? "move to paid" : "move to free"); return; }
      return api("POST", "/users/" + d.admPlanSet + "/plan", { plan: d.plan }).then(function (r) { if (!r.ok) return status(r.data.error, "err"); status("Plan changed for " + r.data.user.email + ".", "ok"); load("accounts"); });
    }
    if (d.admOut) {
      if (d.armed !== "1") { d.armed = "1"; t.textContent = "Confirm sign out"; return; }
      return api("POST", "/users/" + d.admOut + "/signout", {}).then(function (r) { if (!r.ok) return status(r.data.error, "err"); status(r.data.user.email + " is signed out on every device.", "ok"); load("accounts"); });
    }
    if (d.admFeed) { t.disabled = true; t.textContent = "Running"; return api("POST", "/feeds/" + d.admFeed + "/run", {}).then(function (r) { if (!r.ok) status(r.data.error, "err"); else if (r.data.started) { status(r.data.feed.name + " is still fetching. Its source is slow to answer. This page checks again on its own.", "ok"); [10000, 30000, 75000, 150000].forEach(function (ms) { setTimeout(function () { if ($('[data-adm-feed]')) load("keys"); }, ms); }); } else status(r.data.feed.ok ? r.data.feed.name + " answered with " + r.data.feed.readings + " readings." : r.data.feed.name + " failed: " + r.data.feed.error, r.data.feed.ok ? "ok" : "err"); load("keys"); }); }
    if (d.admRead) { t.disabled = true; t.textContent = "Writing"; return api("POST", "/reader/" + d.admRead + "/run", {}).then(function (r) { if (!r.ok) { status(r.data.error, "err"); return load("keys"); } status("Crown is writing. A model can take a minute or two. This page checks again on its own.", "ok"); load("keys"); [15000, 45000, 120000].forEach(function (ms) { setTimeout(function () { if (!$('[data-adm-read]')) return; load("keys"); }, ms); }); }); }
    if (d.admPull) {
      if (d.armed !== "1") { d.armed = "1"; t.textContent = "Confirm pull"; return; }
      return api("POST", "/reader/" + d.admPull + "/pull", {}).then(function (r) { if (!r.ok) return status(r.data.error, "err"); status("The " + r.data.desk.name + " read is down.", "ok"); load("keys"); });
    }
    if (d.admDo === "draft-scan") { t.disabled = true; return api("POST", "/drafts/scan", {}).then(function (r) { if (!r.ok) status(r.data.error, "err"); else status(r.data.added ? r.data.added + " new draft" + (r.data.added === 1 ? "" : "s") + "." : "No new big moves.", "ok"); load("drafts"); }); }
    if (d.admDraft) {
      if (d.act === "remove" && d.armed !== "1") { d.armed = "1"; t.textContent = "Confirm take down"; return; }
      var box = $('[data-draft-text="' + d.admDraft + '"]'); t.disabled = true;
      return api("POST", "/drafts/" + d.admDraft, { action: d.act, text: box ? box.value : undefined }).then(function (r) { if (!r.ok) status(r.data.error, "err"); else status(d.act === "approve" ? "On the map." : d.act === "reject" ? "Rejected." : "Taken down.", "ok"); load("drafts"); });
    }
    if (d.admDone) return api("POST", "/messages/" + d.admDone, { handled: d.to === "1" }).then(function (r) { if (!r.ok) return status(r.data.error, "err"); load("messages"); });
  });

  api("GET", "/session").then(function (r) {
    if (PREVIEW) $('[data-adm="previewnote"]').hidden = false;
    if (r.ok && r.data.enabled === false) { var m = $("[data-adm-form] .msg"); m.textContent = "The admin page is off. Set ADMIN_TOKEN (at least 16 characters) in .env on the server and restart."; m.className = "msg err"; }
    if (r.ok && r.data.signedIn) { gate(true); show("overview"); }
  });
})();
