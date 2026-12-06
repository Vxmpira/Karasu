/* Karasu addresses. Each view, company, future, desk and data point has an address of its own:
     /map  /map/suez  /tickers  /tickers/ORA  /futures/BZ  /desks/energy  /sources  /profile
   The server serves the terminal at every one of them and marks the page with KARASU_ROUTES. The preview, which has no server
   behind it, keeps its #links, so nothing here runs there except the link helper. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.state) return;
  var state = X.state, T = X.T, ON = !!window.KARASU_ROUTES, VIEWS = ["map", "tickers", "desks", "sources", "profile"];
  function symPath(s) { s = String(s); return s.charAt(0) === "/" ? "/futures/" + encodeURIComponent(s.slice(1)) : "/tickers/" + encodeURIComponent(s); }
  /* a link to a view, a ticker ("t"), a data point ("p") or a desk ("d"), in whichever form this page uses */
  X.url = function (kind, id) {
    if (!ON) return "#" + (kind === "t" ? "t-" + String(id).replace("/", "") : kind === "p" ? "p-" + id : id);
    return kind === "t" ? symPath(id) : kind === "p" ? "/map/" + encodeURIComponent(id) : kind === "d" ? "/desks/" + encodeURIComponent(id) : "/" + id;
  };
  X.routed = ON; if (!ON) return;

  var boot = X.boot || { sel: state.sel, ticker: state.ticker }, bootSel = boot.sel, bootTicker = boot.ticker, quiet = false, waitSym = "", waitPoint = "";
  /* the address of what is on screen. The point and ticker the terminal opens with are left off, so /map stays /map */
  function here() {
    var v = state.view;
    if (v === "map") return "/map" + (state.sel && state.sel.hot && state.sel !== bootSel && !state.ship && !state.region && !state.cluster ? "/" + encodeURIComponent(state.sel.id) : "");
    if (v === "tickers") return state.ticker && state.ticker !== bootTicker ? symPath(state.ticker) : "/tickers";
    if (v === "desks") return "/desks" + (state.desk ? "/" + encodeURIComponent(state.desk) : "");
    return VIEWS.indexOf(v) >= 0 ? "/" + v : "/map";
  }
  function title() {
    var v = state.view, t = v === "map" ? (state.sel && state.sel.hot && state.sel !== bootSel ? state.sel.name : "Map") : v === "tickers" ? (state.ticker && state.ticker !== bootTicker ? state.ticker : "Tickers") : v === "desks" ? (function () { var x = X.D[state.desk] ? X.D[state.desk].title : ((X.extraDesks ? X.extraDesks() : []).filter(function (e) { return e.k === state.desk; })[0] || {}).title; return x ? x + " desk" : "Desks"; })() : v === "sources" ? "Sources" : "Profile";
    document.title = t + " · Karasu";
  }
  /* put the address in step with the screen: a new view, ticker or desk is a step you can go back from, a new point on the map is not */
  function sync(replace) {
    if (quiet) return; var p = here(), at = location.pathname.replace(/\/+$/, "") || "/map";
    if (p !== at) { var step = !replace && !(state.view === "map" && at.split("/")[1] === "map"); try { history[step ? "pushState" : "replaceState"](null, "", p); } catch (e) { /* the address stays as it was */ } }
    title();
  }
  X.sync = sync;
  /* show what an address names. `step` is true when a link was pressed, so the browser's back button returns from it */
  function apply(path, step) {
    var a = path.replace(/\/+$/, "").split("/").filter(Boolean).map(function (s) { try { return decodeURIComponent(s); } catch (e) { return s; } }), v = a[0] || "map", id = a[1] || "";
    quiet = true;
    try {
      if (v === "tickers" || v === "futures") {
        var s = id ? (v === "futures" ? "/" : "") + id.toUpperCase() : "";
        if (s && (T[s] || (X.company && X.company(s)))) { X.goTicker(s); document.body.classList.add("tk-open"); }
        else { waitSym = s; if (!s) { document.body.classList.remove("tk-open"); if (!step && bootTicker) state.ticker = bootTicker; } X.show("tickers"); } /* going back to /tickers shows what it showed then */
      } else if (v === "desks") { if (id) state.desk = id.toLowerCase(); X.show("desks"); }
      else if (v === "map") { if (id && X.byId[id] && X.byId[id].hot) X.goPoint(id); else { waitPoint = id; X.show("map"); } }
      else X.show(v === "sources" || v === "profile" ? v : "map");
    } finally { quiet = false; }
    sync(!step);
  }
  /* a company's page waits for the company list, and a point that fills itself waits for its first figure */
  X.onCompanies = function () { if (waitSym && state.view === "tickers" && X.company && X.company(waitSym)) { var s = waitSym; waitSym = ""; quiet = true; try { X.goTicker(s); document.body.classList.add("tk-open"); } finally { quiet = false; } sync(true); } };
  var tries = 0, late = setInterval(function () { if (!waitPoint || ++tries > 40) return clearInterval(late); var p = X.byId[waitPoint]; if (p && p.hot && state.view === "map") { waitPoint = ""; clearInterval(late); quiet = true; try { X.goPoint(p.id); } finally { quiet = false; } sync(true); } }, 750);

  /* links inside the terminal change the view in place. A link opened in a new tab or window is left to the browser */
  document.querySelectorAll('a[data-view]').forEach(function (a) { a.setAttribute("href", "/" + a.dataset.view); });
  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest("a[href]") : null; if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
    var href = a.getAttribute("href"), path = null;
    if (href.charAt(0) === "#") { var h = href.slice(1); path = h.indexOf("t-") === 0 ? "/tickers/" + h.slice(2) : h.indexOf("p-") === 0 ? "/map/" + h.slice(2) : VIEWS.indexOf(h) >= 0 ? "/" + h : ""; }
    else if (/^\/(map|tickers|futures|desks|sources|profile)(\/|$)/.test(href)) path = href;
    if (path === null) return; e.preventDefault(); if (!path) return;
    apply(path, true);
  }, true);
  /* anything else that changes what is on screen (a row, a chip, a key) is followed a moment later */
  ["click", "keyup", "change"].forEach(function (ev) { document.addEventListener(ev, function () { setTimeout(sync, 0); }); });
  window.addEventListener("popstate", function () { apply(location.pathname); });

  /* a link saved before the addresses changed (#desks, #t-HII, #p-suez) still lands in the right place */
  var old = location.hash.slice(1), start = location.pathname;
  if (old) { start = old.indexOf("t-") === 0 ? "/tickers/" + old.slice(2) : old.indexOf("p-") === 0 ? "/map/" + old.slice(2) : VIEWS.indexOf(old) >= 0 ? "/" + old : start; try { history.replaceState(null, "", start); } catch (e) { /* keep going */ } }
  apply(start);
})();
