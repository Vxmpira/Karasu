/* Karasu: the map comes first.
   On a computer the layer list and the details panel fold away to the map's edges, the live feed folds to its
   newest line, and Full map (or the F key) hands the whole frame to the map. Each choice is kept in this browser.
   Picking something on the map opens the details panel again if it was folded. Phones keep their own layout,
   with a taller map. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.state) return;
  var state = X.state, b = document.body, KEY = "karasu-mapfocus";
  var $ = function (s) { return document.querySelector(s); };
  var wrap = $("#mapwrap"), blot = $(".blotter"), bar = $(".mapbar"), cardp = $("#cardp");
  if (!wrap) return;
  var wide = function () { return window.innerWidth > 920; };
  /* first visit: the layer list starts folded (the Layers tab opens it), the details panel open, the feed folded */
  var st = { rail: false, card: true, feed: false, full: false };
  try { var kept = JSON.parse(localStorage.getItem(KEY) || "null"); if (kept) Object.keys(st).forEach(function (k) { if (typeof kept[k] === "boolean") st[k] = kept[k]; }); } catch (e) { /* nothing kept */ }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* storage can be unavailable; the layout still works */ } }

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; }
  var CHEV = function (d) { return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (d === "l" ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6") + '"/></svg>'; };
  var tabL = el("button", "edge edge-l"), tabR = el("button", "edge edge-r");
  tabL.type = tabR.type = "button"; tabL.dataset.mf = "rail"; tabR.dataset.mf = "card";
  wrap.appendChild(tabL); wrap.appendChild(tabR);
  var full = el("button", "fullbtn", '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg><span>Full map</span>');
  full.type = "button"; full.dataset.mf = "full"; full.title = "Full map (F)";
  if (bar) bar.insertBefore(full, bar.querySelector(".zoom"));
  var feedBtn = el("button", "feedbtn"); feedBtn.type = "button"; feedBtn.dataset.mf = "feed";
  var blh = blot && blot.querySelector(".bl-h"); if (blh) blh.appendChild(feedBtn);

  function title() {
    if (state.co) return state.co.one ? (state.co.one.c ? state.co.one.c.n : state.co.one.s) : "Companies";
    if (state.plane) return state.plane.cs; if (state.ship) return state.ship.name || "Ship";
    if (state.sel) return state.sel.name; if (state.cluster) return state.cluster.length + " data points";
    return "";
  }
  function apply(resize) {
    var rail = st.rail && !st.full, card = st.card && !st.full;
    b.classList.toggle("mf-rail-shut", !rail); b.classList.toggle("mf-card-shut", !card);
    b.classList.toggle("mf-feed-open", st.feed && !st.full); b.classList.toggle("mf-full", st.full);
    tabL.innerHTML = rail ? CHEV("l") : '<span>Layers</span>' + CHEV("r");
    tabL.setAttribute("aria-label", rail ? "Fold the layer list" : "Show the layer list"); tabL.classList.toggle("shut", !rail);
    var t = title();
    tabR.innerHTML = card ? CHEV("r") : CHEV("l") + "<span>" + (t ? "Details: " + X.esc(t.length > 28 ? t.slice(0, 27) + "…" : t) : "Details") + "</span>";
    tabR.setAttribute("aria-label", card ? "Fold the details panel" : "Show the details panel"); tabR.classList.toggle("shut", !card);
    full.setAttribute("aria-pressed", st.full); full.querySelector("span").textContent = st.full ? "Exit full map" : "Full map";
    feedBtn.textContent = st.feed ? "Show less" : "Show more"; feedBtn.setAttribute("aria-expanded", st.feed);
    if (resize !== false) window.dispatchEvent(new Event("resize"));
  }
  function toggle(k) {
    if (k === "full") st.full = !st.full;
    else if (st.full && (k === "rail" || k === "card")) { st.full = false; st.rail = k === "rail"; st.card = k === "card"; }
    else st[k] = !st[k];
    save(); apply(k !== "feed");
  }
  document.addEventListener("click", function (e) { var t = e.target.closest("[data-mf]"); if (t) { e.preventDefault(); toggle(t.dataset.mf); } });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "f" && e.key !== "F" || e.ctrlKey || e.metaKey || e.altKey || !wide() || state.view !== "map") return;
    if (e.target.closest && e.target.closest("input,textarea,select,[contenteditable]")) return;
    toggle("full");
  });

  /* picking something on the map opens a folded details panel, so the pick never lands out of sight */
  function sig() { var c = state.co; return [state.sel && state.sel.id, state.cluster && state.cluster.length, state.ship && (state.ship.id || state.ship.name), state.plane && state.plane.hex, c && (c.one ? c.one.s : c.list && c.list.m.length), state.region && (state.region.name || state.region)].join("|"); }
  var last = sig();
  document.addEventListener("click", function (e) {
    if (e.target.closest("[data-mf]")) return;
    setTimeout(function () {
      var now = sig(); if (now === last) return; last = now;
      if (!wide() || state.view !== "map") return;
      if (!now.replace(/\|/g, "")) { apply(false); return; }
      if (!st.card || st.full) { if (st.full) { st.full = false; st.rail = false; } st.card = true; save(); apply(); }
      else apply(false);
    }, 0);
  });
  X.onDraw.push(function () { var t = title(); if (t !== tabR.dataset.t) { tabR.dataset.t = t; if (!st.card || st.full) apply(false); } });
  apply();
  if (cardp) cardp.setAttribute("tabindex", "-1");
})();
