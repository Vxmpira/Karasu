/* Karasu look layer: the curtain drawn while the terminal opens and between tabs, icons on the tabs, and the BlackCrown mark.
   The curtain's percentage follows real steps, not a timer: the curtain is up, the view is built, the view is painted. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.state) return;
  var $ = function (s) { return document.querySelector(s); };
  var cur = $("#curtain"), nameEl = $("#cur-name"), sayEl = $("#cur-say"), fill = $("#cur-fill"), pctEl = $("#cur-pct");
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var SAY = { map: ["Map", "Every data point, ship and place"], tickers: ["Tickers", "Every listed company and what touches it"], desks: ["Desks", "One briefing per subject"], sources: ["Sources", "Where every number comes from"], profile: ["Profile", "Your account and watchlist"] };
  var ICON = { profile: '<circle cx="12" cy="8.5" r="3.7"/><path d="M4.5 20c.8-3.8 3.8-5.8 7.5-5.8s6.700 2 7.500 5.800"/>', map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 0v14m6-12v14"/>', tickers: '<path d="M4 19V9m5 10V5m5 14v-7m5 7V8"/>', desks: '<path d="M4 5h16v6H4zm0 9h7v5H4zm10 0h6v5h-6z"/>', sources: '<path d="M12 3c5 0 8 1.3 8 3s-3 3-8 3-8-1.3-8-3 3-3 8-3Zm-8 3v6c0 1.7 3 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3 3 8 3s8-1.3 8-3v-6"/>' };
  var CROWN = '<svg viewBox="0 0 36 32" aria-hidden="true"><path d="M4 24 L4 9 L12 16 L18 5 L24 16 L32 9 L32 24 Z"/><path d="M8 28 L28 28"/></svg>';

  /* ---------- the curtain ---------- */
  var shown = 0, target = 0, raf = 0, busy = false, after = null;
  function put() { var v = Math.round(shown); fill.style.width = v + "%"; pctEl.textContent = v; }
  function lift() { busy = false; cur.classList.add("out"); var a = after; after = null; setTimeout(function () { if (!busy) { cur.classList.remove("on", "boot", "out"); } }, 160); if (a) a(); }
  function step() {
    raf = 0; if (!busy) return;
    if (shown < target) { shown = Math.min(target, shown + Math.max(2.5, (target - shown) * .3)); put(); }
    if (shown >= 100) return lift();
    raf = requestAnimationFrame(step);
  }
  function go(to) { target = Math.max(target, to); if (!raf && busy) raf = requestAnimationFrame(step); }
  function raise(view, boot) {
    var s = SAY[view] || ["Karasu", ""], top = $(".top"), nav = $(".botnav");
    if (!boot) { nameEl.textContent = s[0]; sayEl.textContent = s[1]; cur.style.top = top ? Math.round(top.getBoundingClientRect().bottom) + "px" : ""; var nh = nav && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect().height : 0; cur.style.bottom = nh ? Math.round(nh) + "px" : ""; }
    cur.classList.remove("out"); cur.classList.add("on"); busy = true; shown = 0; target = 0; put();
  }
  /* between tabs: up at once, the view built once the curtain has been painted, down when the view has been painted too */
  X.curtain = function (view, build) {
    if (reduce || !cur) return build();
    if (busy) { var s = SAY[view]; if (s && !cur.classList.contains("boot")) { nameEl.textContent = s[0]; sayEl.textContent = s[1]; } return build(); }
    raise(view, false); go(36);
    requestAnimationFrame(function () { setTimeout(function () {
      try { build(); } finally { go(84); requestAnimationFrame(function () { go(100); }); }
    }, 0); });
  };
  /* opening the terminal: the page's own code is in, then the map's outline, then the first answer from the server */
  (function boot() {
    if (!cur || !cur.classList.contains("boot")) return;
    if (reduce) { cur.classList.remove("on", "boot"); return; }
    busy = true; shown = 0; target = 0; go(42);
    var t0 = Date.now(), land = $("#land-lo"), mapIn = false, fed = false;
    (X.onFeeds = X.onFeeds || []).push(function () { fed = true; });
    var iv = setInterval(function () {
      var waited = Date.now() - t0;
      if (!mapIn && ((land && land.getAttribute("d")) || X.state.view !== "map" || waited > 2500)) { mapIn = true; go(78); }
      if (mapIn && (fed || !window.KARASU_PLAN || waited > 1400)) { clearInterval(iv); go(100); }
      if (waited > 4000) { clearInterval(iv); go(100); }
    }, 60);
  })();

  /* ---------- the tabs get the same icons the phone's tab bar has ---------- */
  document.querySelectorAll(".tabs a[data-view]").forEach(function (a) {
    var i = ICON[a.dataset.view]; if (!i || a.querySelector("svg")) return;
    a.insertAdjacentHTML("afterbegin", '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + i + "</svg>");
    if (SAY[a.dataset.view]) a.title = SAY[a.dataset.view][1];
  });

  /* ---------- the BlackCrown mark: on the map's corner and at the foot of the page, small and out of the way ---------- */
  var wrap = $("#mapwrap"); if (wrap && !$(".hud")) { var h = document.createElement("div"); h.className = "hud"; h.setAttribute("aria-hidden", "true"); h.innerHTML = CROWN + "<span>BLACKCROWN</span><i>//</i><span>KARASU</span>"; wrap.appendChild(h); }
  var st = $(".status"); if (st && !st.querySelector(".st-crown")) { var c = document.createElement("span"); c.className = "st-crown"; c.setAttribute("aria-hidden", "true"); c.innerHTML = CROWN; st.insertBefore(c, st.firstChild); }
})();
