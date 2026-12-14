/* Karasu public site: sign-in state, forms, the account page and pricing.
   On the server it talks to /api. In the preview build (window.KARASU_PREVIEW) it uses a stand-in so the pages can be reviewed with no server. */
(function () {
  "use strict";
  var PREVIEW = !!window.KARASU_PREVIEW, TERMINAL = window.KARASU_TERMINAL || "/map";
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var demo = { user: null, watch: { tickers: ["PLTR", "HII", "TSN"], points: ["suez"], ships: [] } };
  function fake(method, url, body) {
    var ok = function (d, s) { return Promise.resolve({ ok: true, status: s || 200, data: d }); }, no = function (s, d) { return Promise.resolve({ ok: false, status: s, data: d }); };
    if (url === "/api/config") return ok({ priceMonthly: null, priceYearly: null, linkMonthly: null, linkYearly: null });
    if (url === "/api/auth/signup" || url === "/api/auth/login") {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(body.email || "")) return no(400, { error: "Enter a valid email address.", field: "email" });
      if ((body.password || "").length < 10) return no(400, { error: "Use a password of at least 10 characters.", field: "password" });
      if (url === "/api/auth/signup" && body.agree !== true) return no(400, { error: "You need to accept the terms to create an account.", field: "agree" });
      demo.user = { email: body.email.toLowerCase(), name: body.name || "", plan: "free", created: Date.now() }; return ok({ user: demo.user }, 201);
    }
    if (url === "/api/contact") return (body.message || "").length < 10 ? no(400, { error: "Tell us a little more so we can help.", field: "message" }) : ok({ ok: true }, 201);
    if (!demo.user) return no(401, { error: "Log in first." });
    if (url === "/api/me" && method === "GET") return ok({ user: demo.user, watch: demo.watch });
    if (url === "/api/me" && method === "PATCH") { if ("name" in body) demo.user.name = body.name || ""; ["digest", "alerts"].forEach(function (k) { if (k in body) demo.user[k] = body[k]; }); return ok({ user: demo.user }); }
    if (url === "/api/watchlist") { demo.watch = body; return ok({ watch: body }); }
    if (url === "/api/auth/logout" || (url === "/api/me" && method === "DELETE")) { demo.user = null; return ok({ ok: true }); }
    return ok({ ok: true });
  }
  function api(method, url, body) {
    if (PREVIEW) return fake(method, url, body || {});
    return fetch(url, { method: method, credentials: "same-origin", headers: body ? { "Content-Type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); })
      .catch(function () { return { ok: false, status: 0, data: { error: "We could not reach the server. Check your connection and try again." } }; });
  }
  function go(path) { if (window.KARASU_ROUTE) window.KARASU_ROUTE(path); else location.href = path; }
  function nextPath() { var n = new URLSearchParams(location.search).get("next"); return n && n.charAt(0) === "/" && n.charAt(1) !== "/" && n.indexOf("\\") < 0 ? n : TERMINAL; }
  function say(form, text, kind) { var m = $(".msg", form); if (m) { m.textContent = text || ""; m.className = "msg" + (kind ? " " + kind : ""); } }
  function mark(form, field) { $$("[aria-invalid]", form).forEach(function (e) { e.removeAttribute("aria-invalid"); }); var el = field && form.elements[field]; if (el) { el.setAttribute("aria-invalid", "true"); el.focus(); } }
  function vals(form) { var o = {}; $$("input,select,textarea", form).forEach(function (e) { if (e.name) o[e.name] = e.type === "checkbox" ? e.checked : e.value; }); return o; }

  /* arrivals, pointer light on buttons, and the data point reader */
  document.documentElement.classList.add("js");
  var quiet = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if ("IntersectionObserver" in window && !quiet) { var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }); }, { rootMargin: "0px 0px -8% 0px" }); $$("[data-rise]").forEach(function (e) { io.observe(e); }); }
  else $$("[data-rise]").forEach(function (e) { e.classList.add("in"); });
  document.addEventListener("pointermove", function (e) { var b = e.target.closest && e.target.closest(".btn"); if (!b) return; var r = b.getBoundingClientRect(); b.style.setProperty("--bx", (e.clientX - r.left) + "px"); b.style.setProperty("--by", (e.clientY - r.top) + "px"); }, { passive: true });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-pick]"); if (!b) return; var box = b.closest(".reader");
    $$("[data-pick]", box).forEach(function (x) { x.setAttribute("aria-selected", x === b ? "true" : "false"); });
    $$("[data-ex]", box).forEach(function (x) { x.hidden = x.dataset.ex !== b.dataset.pick; });
  });
  /* the phone menu */
  var menu = $(".menu");
  if (menu) {
    menu.addEventListener("click", function () { var open = !document.body.classList.contains("nav-open"); document.body.classList.toggle("nav-open", open); menu.setAttribute("aria-expanded", open ? "true" : "false"); });
    document.addEventListener("click", function (e) { if (document.body.classList.contains("nav-open") && (e.target.closest(".nav a") || !e.target.closest(".top"))) { document.body.classList.remove("nav-open"); menu.setAttribute("aria-expanded", "false"); } });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && document.body.classList.contains("nav-open")) { document.body.classList.remove("nav-open"); menu.setAttribute("aria-expanded", "false"); menu.focus(); } });
  }
  /* the live numbers: ships tracked, feeds live and the newest entry, asked of the server so they are never older than a minute */
  function stats(st) {
    var box = $("[data-stats]"); if (!box || !st) return;
    var fmt = function (n) { return Number(n).toLocaleString("en-US"); };
    var put = function (k, v) { var li = $('[data-stat="' + k + '"]', box); if (!li) return; if (v === null || v === undefined || v === 0) { li.hidden = true; return; } $("b", li).textContent = fmt(v); li.hidden = false; };
    put("ships", st.ships && st.ships.live ? st.ships.tracked : null); put("feeds", st.feeds); put("companies", st.companies);
    var l = $("[data-latest]"); if (l && st.latest) { $("time", l).textContent = st.latest.when; $("span", l).textContent = st.latest.text; }
  }
  if (!PREVIEW && $("[data-stats]")) api("GET", "/api/stats").then(function (r) { if (r.ok) stats(r.data); });
  if (PREVIEW && window.KARASU_STATS) stats({ companies: null, feeds: null, ships: null, latest: window.KARASU_STATS.latest });

  function hello(name) { var h = new Date().getHours(), g = h < 5 ? "Up late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; return g + (name ? ", " + name.split(" ")[0] : "") + ". " + (h < 5 ? "The map keeps watch at this hour too." : "Here is your corner of the map."); }

  var me = null;
  function paint() {
    document.body.classList.toggle("in", !!me);
    if (PREVIEW) $$('a[href="/map"]').forEach(function (a) { a.href = TERMINAL; a.target = "_blank"; a.rel = "noopener"; });
    var acct = $("[data-me]"); if (!acct || acct.closest("[hidden]")) return;
    if (!me) { if (PREVIEW) go("/login"); return; }
    var u = me.user, paid = u.plan === "paid";
    $('[data-me="email"]').textContent = u.email;
    var dt = new Date(u.created), dd = dt.getDate(), ord = dd % 10 === 1 && dd !== 11 ? "st" : dd % 10 === 2 && dd !== 12 ? "nd" : dd % 10 === 3 && dd !== 13 ? "rd" : "th";
    $('[data-me="since"]').textContent = dt.toLocaleDateString("en-US", { month: "short" }) + " " + dd + ord + ", " + dt.getFullYear();
    $('[data-me="plan"]').textContent = paid ? "Paid" : "Free"; $('[data-me="plan"]').style.color = paid ? "var(--green)" : "var(--mute)";
    $('[data-me="includes"]').textContent = paid ? "Everything: the facts, the reads, the checks and the tied tickers." : "The full map, every company page and the facts on each data point.";
    $("#acct-name").value = u.name || ""; var hi = $("[data-hello]"); if (hi) hi.textContent = hello(u.name);
    /* the two email settings save as soon as they are ticked */
    Array.prototype.forEach.call(document.querySelectorAll("[data-pref]"), function (box) {
      var k = box.dataset.pref; box.checked = u[k] !== false; if (k === "alerts") box.disabled = !paid;
      box.onchange = function () { var b = {}, m = $("[data-pref-msg]"); b[k] = box.checked; api("PATCH", "/api/me", b).then(function (r) { if (r.ok) { me.user = r.data.user; if (m) m.textContent = "Saved."; } else { box.checked = !box.checked; if (m) m.textContent = (r.data && r.data.error) || "Could not save. Try again."; } }); };
    });
    var w = me.watch || {}, rows = [];
    (w.tickers || []).forEach(function (v) { rows.push(["tickers", v, "Ticker"]); }); (w.points || []).forEach(function (v) { rows.push(["points", v, "Data point"]); }); (w.ships || []).forEach(function (v) { rows.push(["ships", v, "Ship"]); });
    var wl = $("[data-wl]"); wl.textContent = "";
    if (!rows.length) { var li0 = document.createElement("li"); li0.innerHTML = "<small>Nothing perched here yet. Press Watch on a ticker, ship or data point in the terminal.</small>"; wl.appendChild(li0); }
    rows.forEach(function (r) { var li = document.createElement("li"), a = document.createElement("span"), b = document.createElement("small"), x = document.createElement("button"); a.textContent = r[1]; b.textContent = r[2]; x.type = "button"; x.textContent = "Remove"; x.onclick = function () { me.watch[r[0]] = me.watch[r[0]].filter(function (v) { return v !== r[1]; }); api("PUT", "/api/watchlist", me.watch).then(paint); }; li.appendChild(a); li.appendChild(b); li.appendChild(x); wl.appendChild(li); });
    /* the email on the account: confirmed or not, with a way to send the link again */
    var vf = $("[data-verify]");
    if (vf) {
      var q = /[?&]verified=([01])/.exec(location.search);
      if (u.verified) { vf.hidden = !q; vf.textContent = "Email confirmed. Thank you."; }
      else if (cfg && cfg.mail) { vf.hidden = false; vf.textContent = (q && q[1] === "0" ? "That link has expired or was already used. " : "This email is not confirmed yet. Look for our message in your inbox. "); var rs = document.createElement("button"); rs.type = "button"; rs.className = "btn sm"; rs.style.marginLeft = "6px"; rs.dataset.do = "verify"; rs.textContent = "Send the link again"; vf.appendChild(rs); }
      else vf.hidden = true;
    }
    var up0 = $("[data-upgrade]"), bl = bill && bill.billing, dayOf = function (ms) { var d = new Date(ms), n = d.getDate(), th = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"; return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()] + " " + n + th + ", " + d.getFullYear(); };
    if (paid) {
      var line = "You are on the paid plan. Thank you.";
      if (bl && bl.periodEnd) line += bl.cancelAtPeriodEnd ? " It is set to end on " + dayOf(bl.periodEnd) + " and will not renew." : " It renews on " + dayOf(bl.periodEnd) + (bl.interval ? ", billed each " + bl.interval + "." : ".");
      if (bl && bl.status === "past_due") line += " The last payment did not go through. Update your card to keep the plan.";
      up0.innerHTML = '<p style="color:var(--mute)"></p>'; up0.firstChild.textContent = line;
      if (bl && bl.portal) { var mb = document.createElement("button"); mb.type = "button"; mb.className = "btn sm"; mb.dataset.do = "portal"; mb.textContent = "Manage billing"; up0.appendChild(mb); }
    }
    else if (cfg && cfg.checkout && (cfg.checkout.monthly || cfg.checkout.yearly)) {
      up0.textContent = "";
      if (/[?&]paid=1/.test(location.search)) { var ty = document.createElement("p"); ty.style.color = "var(--mute)"; ty.textContent = "Thank you. Your plan switches to paid as soon as Stripe confirms the payment, usually within a few seconds."; up0.appendChild(ty); }
      else {
        if (cfg.checkout.founding && cfg.founding) { var fb = document.createElement("button"); fb.type = "button"; fb.className = "btn pri sm"; fb.style.marginRight = "10px"; fb.dataset.do = "checkout"; fb.dataset.plan = "founding"; fb.textContent = "Founding price, " + (cfg.founding.price || "for the first members") + " (" + cfg.founding.left + " left)"; up0.appendChild(fb); }
        [["monthly", "priceMonthly"], ["yearly", "priceYearly"]].forEach(function (k) { if (!cfg.checkout[k[0]]) return; var b = document.createElement("button"); b.type = "button"; b.className = "btn pri sm"; b.style.marginRight = "10px"; b.dataset.do = "checkout"; b.dataset.plan = k[0]; var lbl = cfg[k[1]] || k[0]; if (k[0] === "yearly" && cfg[k[1]] && !/year/i.test(lbl)) lbl += " a year"; if (k[0] === "yearly" && twoFree(cfg)) lbl += ", 2 months free"; b.textContent = "Upgrade, " + lbl; up0.appendChild(b); });
        var fine = document.createElement("p"); fine.className = "fine"; fine.textContent = "Payment is taken by Stripe. Cancel any time. A full refund if you ask within 14 days of your first payment."; up0.appendChild(fine);
      }
    }
    else if (cfg && (cfg.linkMonthly || cfg.linkYearly)) { var up = $("[data-upgrade]"); up.textContent = ""; [["linkMonthly", "priceMonthly", "monthly"], ["linkYearly", "priceYearly", "yearly"]].forEach(function (k) { if (!cfg[k[0]]) return; var a = document.createElement("a"); a.className = "btn pri sm"; a.style.marginRight = "10px"; a.href = cfg[k[0]]; a.textContent = "Upgrade, " + (cfg[k[1]] || k[2]); up.appendChild(a); }); }
  }
  var cfg = null, bill = null;
  /* "$29.99 a month" and "$299": the yearly price is close to ten months of the monthly one, so it reads as two months free */
  function money(s) { var m = /\$\s*([\d,]+(?:\.\d+)?)/.exec(String(s || "")); return m ? Number(m[1].replace(/,/g, "")) : null; }
  function twoFree(c) { var mo = money(c.priceMonthly), yr = money(c.priceYearly); if (!mo || !yr) return false; var months = 12 - yr / mo; return months >= 1.5 && months < 2.5; }
  function pricing() {
    if (!cfg) return; var p = $("[data-price]"); if (!p) return;
    var fd = $("[data-founding]"); if (fd && cfg.founding && cfg.founding.price) { fd.textContent = ""; var fbb = document.createElement("b"); fbb.textContent = "Founding price: " + cfg.founding.price; fd.appendChild(fbb); fd.appendChild(document.createTextNode(" for the first " + cfg.founding.limit + " members, kept for as long as you stay. " + cfg.founding.left + " places left.")); fd.hidden = false; }
    var bd = $("[data-bundle]"); if (bd && cfg.bundle) { bd.textContent = "Want Korvus too? Both for " + cfg.bundle.price + ". "; var ba = document.createElement("a"); ba.href = cfg.bundle.url; ba.textContent = "See the bundle"; bd.appendChild(ba); bd.hidden = false; }
    if (cfg.priceMonthly) { p.textContent = cfg.priceMonthly; var n = $("[data-price-note]"); if (n) n.textContent = (cfg.priceYearly ? "Or " + cfg.priceYearly + " billed yearly" + (twoFree(cfg) ? ", about two months free" : "") + ". " : "") + "Cancel any time. A full refund if you ask within 14 days of your first payment."; var b = $("[data-buy]"); if (b) b.textContent = "Start free, upgrade any time"; }
  }

  var FORMS = {
    login: function (f, v) { return api("POST", "/api/auth/login", { email: v.email, password: v.password }).then(function (r) { if (!r.ok) { say(f, r.data.error, "err"); mark(f, r.data.field || "password"); return; } if (PREVIEW) { me = { user: r.data.user, watch: demo.watch }; go("/account"); paint(); } else location.href = nextPath(); }); },
    signup: function (f, v) { return api("POST", "/api/auth/signup", { name: v.name, email: v.email, password: v.password, agree: v.agree, desk: v.desk || undefined, digest: v.digest, alerts: v.alerts }).then(function (r) { if (!r.ok) { say(f, r.data.error, "err"); mark(f, r.data.field); return; } if (PREVIEW) { me = { user: r.data.user, watch: demo.watch }; go("/account"); paint(); } else location.href = /[?&]next=/.test(location.search) ? nextPath() : (v.desk ? "/desks/" + encodeURIComponent(v.desk) + "?tour=1" : TERMINAL + "?tour=1"); }); },
    contact: function (f, v) { return api("POST", "/api/contact", v).then(function (r) { if (!r.ok) { say(f, r.data.error, "err"); mark(f, r.data.field); return; } f.reset(); mark(f); say(f, "Thank you. Your message is with us and a person will reply by email.", "ok"); }); },
    forgot: function (f, v) { if (PREVIEW) { say(f, "On the live site a link is sent to that address.", "ok"); return Promise.resolve(); } return api("POST", "/api/auth/forgot", { email: v.email }).then(function (r) { if (!r.ok) { say(f, r.data.error, "err"); mark(f, r.data.field); return; } f.reset(); mark(f); say(f, "If that email has an account, a link is on its way. It works for one hour. Check the spam folder too.", "ok"); }); },
    reset: function (f, v) { var t = (/[?&]token=([0-9a-f]{64})/.exec(location.search) || [])[1]; if (!t) { say(f, "This page needs the link from the email. Ask for a new one below.", "err"); return Promise.resolve(); } return api("POST", "/api/auth/reset", { token: t, password: v.password }).then(function (r) { if (!r.ok) { say(f, r.data.error, "err"); mark(f, r.data.field); return; } location.href = "/account"; }); },
    name: function (f, v) { return api("PATCH", "/api/me", { name: v.name }).then(function (r) { if (r.ok) { me.user = r.data.user; say(f, "Saved.", "ok"); } else say(f, r.data.error, "err"); }); },
    password: function (f, v) { return api("POST", "/api/me/password", v).then(function (r) { if (!r.ok) { say(f, r.data.error, "err"); mark(f, r.data.field); return; } f.reset(); mark(f); say(f, "Password changed.", "ok"); }); },
    "delete": function (f, v) { return api("DELETE", "/api/me", { password: v.password }).then(function (r) { if (!r.ok) { say(f, r.data.error, "err"); mark(f, r.data.field); return; } me = null; go("/"); paint(); }); }
  };
  document.addEventListener("submit", function (e) {
    var f = e.target.closest("form[data-form]"); if (!f) return; e.preventDefault();
    var b = $("button[type=submit]", f); say(f, ""); b.disabled = true;
    FORMS[f.dataset.form](f, vals(f)).then(function () { b.disabled = false; });
  });
  document.addEventListener("click", function (e) {
    var v = e.target.closest("[data-do='verify']"); if (!v) return;
    v.disabled = true; api("POST", "/api/auth/verify/send", {}).then(function (r) { v.textContent = r.ok ? "Sent. Check your inbox" : "Not sent"; if (!r.ok) { var m = document.createElement("span"); m.className = "msg err"; m.textContent = " " + ((r.data && r.data.error) || "Try again in a few minutes."); v.parentNode.appendChild(m); } });
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-do='checkout'],[data-do='portal']"); if (!b) return;
    b.disabled = true; var was = b.textContent; b.textContent = "Opening Stripe";
    api("POST", "/api/billing/" + b.dataset.do, b.dataset.do === "checkout" ? { plan: b.dataset.plan } : {}).then(function (r) {
      if (r.ok && r.data.url) { location.href = r.data.url; return; }
      b.disabled = false; b.textContent = was; var m = document.createElement("p"); m.className = "msg err"; m.textContent = (r.data && r.data.error) || "That did not work. Try again in a moment."; b.parentNode.appendChild(m);
    });
  });
  document.addEventListener("click", function (e) { if (e.target.closest("[data-do='signout']")) api("POST", "/api/auth/logout", {}).then(function () { me = null; go("/"); paint(); }); });

  api("GET", "/api/config").then(function (r) { if (r.ok) { cfg = r.data; pricing(); paint(); } });
  /* The coverage table says what is live by asking the server, so it never lists a feed as working when it is not. */
  if ($("[data-cov]")) api("GET", "/api/coverage").then(function (r) {
    if (!r.ok || !r.data || !r.data.live) return; var live = r.data.live;
    $$("[data-cov]").forEach(function (tr) {
      var cell = $(".s", tr); if (!cell) return;
      var up = tr.getAttribute("data-cov").split(",").some(function (id) { return live.indexOf(id) >= 0; }), was = cell.classList.contains("on");
      if (up) { cell.className = "s on"; cell.textContent = "Live feed"; }
      else if (was) { cell.className = "s hand"; cell.textContent = "Reconnecting"; }
    });
  });
  function who() { return api("GET", PREVIEW ? "/api/me" : "/api/session").then(function (r) { me = r.ok && r.data && r.data.user ? r.data : null; if (!me || PREVIEW) return paint(); return api("GET", "/api/billing").then(function (b) { bill = b.ok ? b.data : null; paint(); }); }); }
  who();
  /* back from Stripe: the webhook lands a moment after the redirect, so look again a few times */
  if (/[?&]paid=1/.test(location.search)) [3000, 8000, 20000].forEach(function (ms) { setTimeout(who, ms); });
  window.KARASU_SITE = { paint: paint };
})();
