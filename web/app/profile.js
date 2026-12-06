/* Karasu profile tab: who is signed in, their plan, what they watch, and account settings.
   With no server behind it (the preview) it shows a labeled sample and keeps the forms off. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.session) return;
  var esc = X.esc, T = X.T, $ = function (s, r) { return (r || document).querySelector(s); };
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function day(ms) { var d = new Date(ms), n = d.getDate(), s = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"; return MON[d.getMonth()] + " " + n + s + ", " + d.getFullYear(); }
  function post(url, method, body) { return fetch(url, { method: method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, j: j }; }); }); }
  var SAMPLE = { name: "Sample Trader", email: "you@example.com", plan: X.state.plan === "free" ? "free" : "paid", created: Date.UTC(2026, 10, 21), devices: 2 };
  var PLAN = {
    free: ["Free", "What was seen on every data point, with its source and date.", ["The map, ships and every layer", "The ticker screener and company pages", "A watchlist that follows you"], ["The read on each data point", "How to check it", "Which stocks and futures it touches"]],
    paid: ["Paid", "Everything on the map, with the read, the checks and the ties.", ["The map, ships and every layer", "The read on each data point", "How to check it, step by step", "Which stocks and futures it touches, and why", "Desk briefings"], []]
  };

  X.profile = function () {
    var box = $("#pf"); if (!box) return;
    var me = X.session(), live = !!me, u = me || SAMPLE, w = X.watchList(), pl = PLAN[u.plan === "paid" ? "paid" : "free"];
    var ini = (u.name || u.email).trim().slice(0, 1).toUpperCase(), off = live ? "" : " disabled";
    var chips = function (k, label, fn) { return '<div class="pf-w"><h4>' + label + " <span>" + w[k].length + "</span></h4>" + (w[k].length ? '<div class="pf-chips">' + w[k].slice(0, 24).map(fn).join("") + "</div>" : '<p class="pf-none">None yet.</p>') + "</div>"; };
    box.innerHTML =
      '<header class="pf-head"><div class="pf-av" aria-hidden="true">' + esc(ini) + '</div><div class="pf-id"><h2>' + esc(u.name || "Your account") + "</h2><p>" + esc(u.email) + '</p></div><div class="pf-tags"><span class="pf-plan ' + (u.plan === "paid" ? "paid" : "free") + '">' + pl[0] + " plan</span>" + (u.owner ? '<span class="pf-plan paid">Owner</span>' : "") + (live ? "" : '<span class="pf-sample">Preview · sample account</span>') + "</div></header>" +
      '<div class="pf-grid">' +
        '<section class="blk pf-card"><h3 class="kick">Account</h3><dl class="pf-kv"><dt>Name</dt><dd>' + esc(u.name || "Not set") + "</dd><dt>Email</dt><dd>" + esc(u.email) + "</dd><dt>Member since</dt><dd>" + day(u.created) + "</dd><dt>Signed in on</dt><dd>" + (u.devices || 1) + (u.devices === 1 || !u.devices ? " device" : " devices") + '</dd></dl><p class="pf-note">A crow remembers a face. This one is yours.</p></section>' +
        '<section class="blk pf-card"><h3 class="kick">Plan</h3><p class="pf-lede"><b>' + pl[0] + ".</b> " + pl[1] + '</p><ul class="pf-list">' + pl[2].map(function (t) { return "<li>" + t + "</li>"; }).join("") + pl[3].map(function (t) { return '<li class="no">' + t + "</li>"; }).join("") + '</ul><a class="btn" href="/account#plan">' + (u.plan === "paid" ? "Manage plan" : "See the paid plan") + "</a></section>" +
        '<section class="blk pf-card pf-wide"><h3 class="kick">Watchlist</h3><div class="pf-ws">' +
          chips("tickers", "Tickers", function (s) { return '<a href="' + esc(X.url ? X.url("t", s) : "#t-" + s.replace("/", "")) + '">' + esc(s) + "</a>"; }) +
          chips("points", "Data points", function (id) { var p = X.byId[id]; return p && p.hot ? '<a href="' + esc(X.url ? X.url("p", id) : "#p-" + id) + '">' + esc(p.lab || p.name) + "</a>" : ""; }) +
          chips("ships", "Ships", function (id) { return '<button type="button" data-x="ship:' + esc(id) + '">' + esc(id) + "</button>"; }) +
        "</div></section>" +
        '<section class="blk pf-card"><h3 class="kick">Display name</h3><form data-pf="name"><label>Name<input name="name" maxlength="80" autocomplete="name" value="' + esc(u.name || "") + '"' + off + '></label><p class="pf-msg" role="status"></p><button class="btn" type="submit"' + off + ">Save name</button></form></section>" +
        '<section class="blk pf-card"><h3 class="kick">Password</h3><form data-pf="pw"><label>Current password<input type="password" name="current" autocomplete="current-password" required' + off + '></label><label>New password<input type="password" name="next" autocomplete="new-password" minlength="10" required' + off + '></label><p class="pf-msg" role="status"></p><button class="btn" type="submit"' + off + ">Change password</button><p class=\"pf-fine\">Ten characters or more. Changing it signs out your other devices.</p></form></section>" +
        '<section class="blk pf-card"><h3 class="kick">Sessions</h3><p class="pf-lede">Signed in on ' + (u.devices || 1) + (u.devices === 1 || !u.devices ? " device." : " devices.") + '</p><p class="pf-msg" role="status" data-pf="smsg"></p><div class="pf-row"><button class="btn" type="button" data-pf="others"' + off + '>Sign out other devices</button><button class="btn" type="button" data-pf="out"' + off + '>Sign out</button></div><p class="pf-fine">Billing, plan changes and closing the account are on the <a href="/account">account page</a>. Questions go to <a href="/contact">contact</a>.' + (u.owner ? ' You are the owner: accounts, messages, keys and feeds are on the <a href="/admin">admin page</a>.' : "") + "</p></section>" +
      "</div>" + (live ? "" : '<p class="pf-fine pf-foot">This is the preview, so the profile shows a sample and the forms are off. On the live site it shows the signed-in account.</p>');
  };

  document.addEventListener("submit", function (e) {
    var f = e.target.closest("[data-pf]"); if (!f || !X.session()) return; e.preventDefault();
    var msg = $(".pf-msg", f), me = X.session(), say = function (t, bad) { msg.textContent = t; msg.className = "pf-msg" + (bad ? " bad" : " ok"); };
    if (f.dataset.pf === "name") post("/api/me", "PATCH", { name: f.name.value }).then(function (r) { if (!r.ok) return say(r.j.error || "That did not save.", true); me.name = r.j.user.name; X.profile(); var m = $('[data-pf="name"] .pf-msg'); m.textContent = "Saved."; m.className = "pf-msg ok"; }, function () { say("No connection. Try again.", true); });
    if (f.dataset.pf === "pw") post("/api/me/password", "POST", { current: f.current.value, next: f.next.value }).then(function (r) { if (!r.ok) return say(r.j.error || "That did not save.", true); f.reset(); me.devices = 1; say("Password changed. Other devices are signed out."); }, function () { say("No connection. Try again.", true); });
  });
  document.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-pf]"); if (!b || !X.session()) return; var me = X.session();
    if (b.dataset.pf === "others") post("/api/me/signout-others", "POST").then(function (r) { if (r.ok) { me.devices = r.j.devices; X.profile(); var m = $('[data-pf="smsg"]'); m.textContent = "Other devices are signed out."; m.className = "pf-msg ok"; } });
    if (b.dataset.pf === "out") post("/api/auth/logout", "POST").then(function () { location.href = "/"; }, function () { location.href = "/"; });
  });
  if (X.state.view === "profile") X.profile();
})();
