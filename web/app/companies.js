/* Karasu: listed companies on the map, one pin per headquarters.
   The server reads each company's business address from its SEC filings and puts the pin on that city's
   centre, using GeoNames' list of cities (see server/sites.mjs). A pin is never a street address, and a
   company whose city is not on the list is left off rather than guessed. GeoNames' data is under CC BY 4.0,
   which asks for a visible credit: the map and every card carry it.
   Close together, pins merge into one bubble with a count. When a data point is open, the headquarters of
   the companies it touches get a ring, so the read and the companies sit on one map.
   Loads after flights.js and plugs into the same hooks. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.state || !X.proj) return;
  var state = X.state, proj = X.proj, esc = X.esc, T = X.T || {};
  var $ = function (s) { return document.querySelector(s); };
  var COLOR = "#EDEAF5", RING = "#FF3FA4", LARGE = 10000; /* market value in $M: 10,000 is $10 billion */
  var CC = "https://creativecommons.org/licenses/by/4.0/", GN = "https://www.geonames.org/", SEC = "https://www.sec.gov/edgar/search/";
  var sites = [], info = null, ready = false, failed = false, joined = false;
  var FILTERS = [["large", "Large"], ["tied", "Tied"], ["all", "All"]];
  state.cos = true; state.co = null;
  try { state.coF = localStorage.getItem("karasu-cof") || "large"; } catch (e) { state.coF = "large"; }
  if (!FILTERS.some(function (f) { return f[0] === state.coF; })) state.coF = "large";

  /* the canvas sits under the ships and planes, and lets every pointer through */
  var ship = $("#shipc"); if (!ship) return;
  var cv = document.createElement("canvas"); cv.id = "coc"; cv.setAttribute("aria-hidden", "true");
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  ship.parentNode.insertBefore(cv, ship);
  var ctx = cv.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1);
  var cred = document.createElement("div"); cred.className = "tilecred cocred"; cred.hidden = true;
  cred.innerHTML = 'Company HQs <a href="' + SEC + '" target="_blank" rel="noopener">SEC</a> · cities <a href="' + GN + '" target="_blank" rel="noopener">GeoNames</a> <a href="' + CC + '" target="_blank" rel="noopener">CC BY</a>';
  ship.parentNode.appendChild(cred);

  /* ---------- the data: the sites list, joined to the company list once both are in */
  function key(s) { return String(s).replace(".", "-"); }
  function tiedTo(s) { return (X.tix && (X.tix[s] || X.tix[s.replace("-", ".")])) || []; }
  function pageSym(s) { return !T[s] && T[s.replace("-", ".")] ? s.replace("-", ".") : s; }
  function join() {
    if (joined || !ready || !X.companies || !X.companies().length) return;
    sites.forEach(function (o) { o.c = X.company(o.s) || null; o.cap = o.c && o.c.cap || 0; o.tied = tiedTo(o.s).length; });
    sites.sort(function (a, b) { return b.cap - a.cap; }); /* biggest first, so they win the labels */
    joined = true; X.renderLayers(); draw();
  }
  function shown(o) {
    if (state.coF === "all") return true;
    if (state.coF === "tied") return o.tied > 0;
    return o.cap >= LARGE || o.tied > 0;
  }
  function count() { var n = 0; for (var i = 0; i < sites.length; i++) if (shown(sites[i])) n++; return n; }

  /* ---------- drawing: bubbles when pins crowd, single pins when they do not */
  var SEEN = [], CELL = 30;
  function cityOf(o) { var c = o.c; return c ? [c.city, c.st || c.c].filter(Boolean).join(", ") : ""; }
  function draw() {
    var t = state.t, d = X.dims(); if (!t || !d.W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, d.W, d.H);
    SEEN.length = 0;
    var on = state.view === "map" && sites.length && joined;
    cred.hidden = !(on && state.cos);
    if (!on) return;
    var rel = t.k / d.k0, grid = {}, cells = [];
    if (state.cos) for (var i = 0; i < sites.length; i++) {
      var o = sites[i]; if (!shown(o)) continue;
      var x = o.b[0] * t.k + t.x, y = o.b[1] * t.k + t.y;
      if (x < -20 || x > d.W + 20 || y < -20 || y > d.H + 20) continue;
      var gk = Math.floor(x / CELL) + ":" + Math.floor(y / CELL), g = grid[gk];
      if (!g) { g = grid[gk] = { m: [], x: 0, y: 0, pts: {} }; cells.push(g); }
      g.m.push(o); g.x += x; g.y += y; g.pts[o.lon + "," + o.lat] = 1;
    }
    var taken = [];
    function free(x, y, w, h) { for (var j = 0; j < taken.length; j++) { var r = taken[j]; if (x < r[2] && x + w > r[0] && y < r[3] && y + h > r[1]) return false; } taken.push([x, y, x + w, y + h]); return true; }
    ctx.lineJoin = "round";
    cells.forEach(function (g) {
      var n = g.m.length, x = g.x / n, y = g.y / n, one = Object.keys(g.pts).length === 1;
      g.sx = x; g.sy = y; g.one = one;
      if (n === 1) {
        var o = g.m[0], r = o.cap >= 200000 ? 5 : o.cap >= LARGE ? 4 : 3;
        g.r = r; SEEN.push(g);
        ctx.fillStyle = COLOR; ctx.strokeStyle = "#08070B"; ctx.lineWidth = 1.4; ctx.globalAlpha = .92;
        ctx.beginPath(); ctx.rect(x - r, y - r, r * 2, r * 2); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
        return;
      }
      var R = Math.min(15, 6.5 + 2 * Math.log2(n)); g.r = R; SEEN.push(g);
      ctx.fillStyle = "rgba(8,7,11,.82)"; ctx.strokeStyle = "rgba(237,234,245,.6)"; ctx.lineWidth = 1.1;
      /* a rounded square, so a crowd of companies never reads as a crowd of data points, which are round */
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - R, y - R, R * 2, R * 2, 4); else ctx.rect(x - R, y - R, R * 2, R * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "rgba(237,234,245,.85)"; ctx.font = "600 " + (n >= 100 ? 9.5 : 10.5) + "px 'JetBrains Mono', monospace"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(n >= 1000 ? Math.round(n / 100) / 10 + "k" : String(n), x, y + .5);
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
    });
    /* labels: tickers on single pins, the city on a bubble that is all one city, once zoomed in enough to have room */
    if (rel >= 2.5) {
      ctx.font = "500 10.5px 'JetBrains Mono', monospace";
      SEEN.slice().sort(function (a, b) { return b.m[0].cap - a.m[0].cap; }).forEach(function (g) {
        var text = g.m.length === 1 ? g.m[0].s : g.one && rel >= 4 ? (cityOf(g.m[0]).split(",")[0] || "") : "";
        if (!text) return;
        var w = ctx.measureText(text).width, lx = g.sx + g.r + 5, ly = g.sy + 4;
        if (!free(lx - 2, ly - 10, w + 4, 13)) return;
        ctx.lineWidth = 3; ctx.strokeStyle = "#08070B"; ctx.strokeText(text, lx, ly); ctx.fillStyle = "rgba(237,234,245,.86)"; ctx.fillText(text, lx, ly);
      });
    }
    if (state.cos) rings(t, d);
    if (state.co && state.co.one) mark(state.co.one, t);
  }
  /* the open data point's companies, ringed in pink wherever they are, whatever the filter says */
  function ringSyms() { var p = state.sel; return p && p.tied ? p.tied.map(function (x) { return key(x[0]); }) : []; }
  function rings(t, d) {
    var want = ringSyms(); if (!want.length) return;
    var set = {}; want.forEach(function (s) { set[s] = 1; });
    ctx.font = "600 10.5px 'JetBrains Mono', monospace";
    sites.forEach(function (o) {
      if (!set[o.s]) return;
      var x = o.b[0] * t.k + t.x, y = o.b[1] * t.k + t.y; if (x < -10 || x > d.W + 10 || y < -10 || y > d.H + 10) return;
      ctx.strokeStyle = RING; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 9, 0, 6.2832); ctx.stroke();
      ctx.fillStyle = COLOR; ctx.strokeStyle = "#08070B"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.rect(x - 3.5, y - 3.5, 7, 7); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = "#08070B"; ctx.strokeText(o.s, x + 13, y - 6); ctx.fillStyle = RING; ctx.fillText(o.s, x + 13, y - 6);
    });
  }
  function mark(o, t) {
    var x = o.b[0] * t.k + t.x, y = o.b[1] * t.k + t.y;
    ctx.strokeStyle = COLOR; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 11, 0, 6.2832); ctx.stroke();
  }
  function at(m) {
    if (!state.cos || state.view !== "map") return null;
    var best = null, bd = Infinity;
    for (var i = 0; i < SEEN.length; i++) {
      var g = SEEN[i], r = Math.max(g.r + 3, 9), dd = (g.sx - m[0]) * (g.sx - m[0]) + (g.sy - m[1]) * (g.sy - m[1]);
      if (dd < r * r && dd < bd) { bd = dd; best = g; }
    }
    return best;
  }

  /* ---------- the cards */
  function coName(o) { return o.c ? o.c.n : o.s; }
  function oneHTML(o) {
    var c = o.c || {}, city = cityOf(o), tix = tiedTo(o.s);
    var h = '<div class="card"><div class="card-top"><span class="lyrchip" style="--c:' + COLOR + '"><span class="cosq"></span>Company</span><span class="soonchip" style="border-style:solid">Headquarters</span></div>' +
      "<h2>" + esc(coName(o)) + "</h2>";
    var spec = [["Ticker", o.s + (c.x ? " · " + c.x : "")], ["Sector", c.sec], ["Industry", c.ind], ["Headquarters", city], ["Market value", c.cap ? X.capText(c.cap) : null]].filter(function (x) { return x[1]; });
    h += '<div class="sec"><h3 class="kick">What we see</h3><p>' + esc(coName(o)) + " gives " + esc(city || "this city") + " as its business address in its filings with the SEC. The pin sits on the centre of that city, not on the building, and it marks the head office, not its plants or stores.</p>" +
      '<dl class="spec" style="margin-top:12px">' + spec.map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("") + "</dl></div>";
    h += '<div class="sec"><h3 class="kick">On the map</h3>' + (tix.length
      ? '<p class="src" style="margin:0 0 8px">' + tix.length + (tix.length === 1 ? " data point names " : " data points name ") + esc(o.s) + ".</p>" + tix.slice(0, 6).map(function (x) { return X.pointRow(x.p.id, x.w); }).join("") + (tix.length > 6 ? '<p class="src">Open the ticker page for the other ' + (tix.length - 6) + ".</p>" : "")
      : "<p>No data point on the map names " + esc(o.s) + " yet. The ticker page lists what it is tied to through its sector.</p>") + "</div>";
    h += '<div class="sec"><button type="button" class="cobtn" data-sym="' + esc(pageSym(o.s)) + '">Open the ' + esc(o.s) + " ticker page</button></div>";
    return h + '<p class="src">Business address from the company\'s SEC filings. City positions from <a href="' + GN + '" target="_blank" rel="noopener">GeoNames</a>, under <a href="' + CC + '" target="_blank" rel="noopener">CC BY 4.0</a>. Research, not investment advice.</p></div>';
  }
  function listHTML(g) {
    var list = g.m.slice().sort(function (a, b) { return (b.tied - a.tied) || (b.cap - a.cap); }), by = {}, top = "";
    list.forEach(function (o) { var c = cityOf(o); if (c) { by[c] = (by[c] || 0) + 1; if (!top || by[c] > by[top]) top = c; } });
    var head = list.length + " companies" + (!top ? " in this area" : g.one ? " in " + top : " around " + top.split(",")[0]), tiedN = list.filter(function (o) { return o.tied; }).length;
    var rows = list.slice(0, 120).map(function (o) {
      return '<button type="button" class="tie co" data-co="' + esc(o.s) + '"><span class="sym">' + esc(o.s) + '</span><span class="why"><b>' + esc(coName(o)) + "</b>" + (o.c && o.c.sec ? " · " + esc(o.c.sec) : "") + (o.tied ? " · on " + o.tied + (o.tied === 1 ? " data point" : " data points") : "") + '</span><span class="capv">' + (o.cap ? X.capText(o.cap) : "") + "</span></button>";
    }).join("");
    return '<div class="card"><div class="card-top"><span class="lyrchip" style="--c:' + COLOR + '"><span class="cosq"></span>Companies</span></div><h2>' + esc(head) + "</h2>" +
      '<div class="sec"><p>' + (tiedN ? tiedN + " of them " + (tiedN === 1 ? "is" : "are") + " named on a data point, listed first, and the rest follow by market value." : "Listed by market value.") + " Pick one to see it on its own.</p>" +
      '<div class="ties">' + rows + "</div>" + (list.length > 120 ? '<p class="src">The list stops at 120. Search for the rest.</p>' : "") + "</div>" +
      '<p class="src">Business addresses from SEC filings. City positions from <a href="' + GN + '" target="_blank" rel="noopener">GeoNames</a>, under <a href="' + CC + '" target="_blank" rel="noopener">CC BY 4.0</a>. Research, not investment advice.</p></div>';
  }
  function open(co) {
    if (X.clear) X.clear(); state.sel = null; state.cluster = null; state.co = co;
    X.renderCard(); X.draw();
  }
  /* a bubble of one city opens the list; a bubble that spans cities zooms in until it splits */
  function pick(g) {
    if (g.m.length === 1) return open({ one: g.m[0] });
    var k = state.t.k / X.dims().k0, lo = [180, 90], hi = [-180, -90];
    g.m.forEach(function (o) { lo[0] = Math.min(lo[0], o.lon); lo[1] = Math.min(lo[1], o.lat); hi[0] = Math.max(hi[0], o.lon); hi[1] = Math.max(hi[1], o.lat); });
    /* one city, or one metro area (about 50 km across), is a list rather than another zoom */
    if (g.one || k > 60 || Math.max(hi[0] - lo[0], hi[1] - lo[1]) < .5) return open({ list: g });
    var pad = Math.max(.15, (hi[0] - lo[0]) * .15);
    X.go(X.boundsT([[lo[0] - pad, lo[1] - pad], [hi[0] + pad, hi[1] + pad]]), 700);
  }

  /* ---------- hooks: the card, clearing, clicks, hover, the layer list */
  var panel0 = X.panel;
  X.panel = function () {
    if (state.co && (state.sel || state.ship || state.region || state.cluster || state.plane)) state.co = null;
    return state.co ? (state.co.one ? oneHTML(state.co.one) : listHTML(state.co.list)) : panel0 ? panel0() : "";
  };
  var clear0 = X.clear; X.clear = function () { state.co = null; if (clear0) clear0(); };
  var click0 = X.mapClick; X.mapClick = function (m) { var g = state.t ? at(m) : null; if (g) return pick(g); if (click0) click0(m); };
  var tip = $("#shiptip");
  function tipFor(g, m) {
    if (!tip) return;
    var o = g.m[0];
    tip.textContent = g.m.length === 1 ? o.s + " · " + coName(o) + (cityOf(o) ? " · " + cityOf(o) : "") : g.m.length + " companies" + (g.one ? " · " + cityOf(o) : " · click to see them");
    tip.style.left = Math.min(m[0] + 14, X.dims().W - 260) + "px"; tip.style.top = (m[1] + 14) + "px"; tip.hidden = false;
  }
  var hover0 = X.mapHover; X.mapHover = function (m) { var g = at(m); if (g) { tipFor(g, m); return g; } return hover0 ? hover0(m) : null; };
  /* the outline map sends clicks straight to the ships' own listener, so companies are checked on the way down,
     after the data point markers and the planes */
  var mapEl = $("#map");
  function local(e) { var r = mapEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  if (mapEl) {
    mapEl.addEventListener("click", function (e) { if (!state.t || e.target.closest("g.mk")) return; var g = at(local(e)); if (g) { e.stopImmediatePropagation(); pick(g); } }, true);
    mapEl.addEventListener("mousemove", function (e) { if (e.target.closest("g.mk")) return; var m = local(e), g = at(m); if (g) { e.stopImmediatePropagation(); tipFor(g, m); mapEl.style.cursor = "pointer"; } }, true);
  }
  /* a company in a list, or a ticker link, opens its card */
  document.addEventListener("click", function (e) {
    var b = e.target.closest("[data-co]"); if (!b) return;
    var s = b.getAttribute("data-co"), o = sites.filter(function (x) { return x.s === s; })[0];
    if (o) { open({ one: o }); X.flyTo({ xy: o.b }, 6); }
  });
  var rows0 = X.layerRows;
  X.layerRows = function () {
    var ct = failed ? "unavailable" : !joined ? "loading" : count().toLocaleString() + " HQs";
    return (rows0 ? rows0() : "") + '<button type="button" class="lyr-row" style="--c:' + COLOR + '" data-x="cos" aria-pressed="' + state.cos + '"><span class="sw"></span><span class="cosq big" aria-hidden="true"></span><span class="nm">Companies</span><span class="ct">' + ct + "</span></button>" +
      (state.cos ? '<div class="cof" role="group" aria-label="Which companies">' + FILTERS.map(function (f) { return '<button type="button" data-x="cof-' + f[0] + '" aria-pressed="' + (state.coF === f[0]) + '" title="' + (f[0] === "large" ? "Worth $10 billion or more, plus any named on a data point" : f[0] === "tied" ? "Only companies named on a data point" : "Every company with a headquarters on the list") + '">' + f[1] + "</button>"; }).join("") + "</div>" : "");
  };
  var act0 = X.act;
  X.act = function (x, el) {
    if (x === "cos") { state.cos = !state.cos; if (!state.cos && state.co) { state.co = null; X.renderCard(); } X.renderLayers(); X.draw(); return; }
    if (x && x.indexOf("cof-") === 0) { state.coF = x.slice(4); try { localStorage.setItem("karasu-cof", state.coF); } catch (e) {} X.renderLayers(); X.draw(); return; }
    return act0 ? act0(x, el) : undefined;
  };
  X.onFit.push(function (W, H) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); });
  X.onDraw.push(draw);
  X.companySites = { list: function () { return sites; }, seen: function () { return SEEN; }, at: function (m) { return at(m); }, info: function () { return info; }, open: function (s) { var o = sites.filter(function (x) { return x.s === key(s); })[0]; if (o) { open({ one: o }); X.flyTo({ xy: o.b }, 6); } return !!o; } };

  var lg = $("#legend");
  if (lg) lg.insertAdjacentHTML("beforeend", '<span><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="5" y="5" width="8" height="8" fill="#EDEAF5" stroke="#08070B"/></svg>Company headquarters.</span>' +
    '<span><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><rect x="1.5" y="1.5" width="15" height="15" rx="3" fill="#08070B" stroke="#EDEAF5" stroke-opacity=".6"/><text x="9" y="12.2" text-anchor="middle" style="font:700 8px JetBrains Mono,monospace;fill:#EDEAF5">7</text></svg>Companies close together. Open it or zoom in.</span>');
  var d0 = X.dims(); if (d0.W) { cv.width = Math.round(d0.W * dpr); cv.height = Math.round(d0.H * dpr); }
  fetch((window.KARASU_FILES || "") + "sites.json").then(function (r) { if (!r.ok) throw new Error("none"); return r.json(); }).then(function (j) {
    info = j; var f = j.fields || ["s", "lon", "lat"], si = f.indexOf("s"), xi = f.indexOf("lon"), yi = f.indexOf("lat");
    sites = j.rows.map(function (r) { return { s: r[si], lon: r[xi], lat: r[yi], b: proj([r[xi], r[yi]]) }; });
    ready = true; join();
  }).catch(function () { failed = true; X.renderLayers(); });
  /* route.js and others may set X.onCompanies too, so wait on the company list by looking, not by hook */
  var tries = 0; (function wait() { join(); if (!joined && tries++ < 120) setTimeout(wait, 500); })();
})();
