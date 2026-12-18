/* Karasu: ships, state and country panels, listed companies, API record.
   Loads after the core script in index.html and plugs into its hooks (window.KX). */
(function () {
  "use strict";
  var X = window.KX; if (!X) return;
  var K = X.K, P = X.P, T = X.T, LAY = X.LAY, state = X.state, proj = X.proj, esc = X.esc, fmt = X.fmt;
  var $ = function (s) { return document.querySelector(s); };
  state.ships = true; state.ship = null; state.region = null;

  /* ================= listed companies ================= */
  var CO = [], coBy = {}, coState = {}, coCountry = {}, coReady = false;
  /* companies on each country's own exchanges, from the weekly OpenFIGI listings feed: country -> [{market, count, rows: [[ticker, name]]}] */
  var ABROAD = {}, abroadReady = false;
  function symKey(s) { return String(s).replace(".", "-"); }
  function cap(m) { return !m ? "" : m >= 1e6 ? "$" + (m / 1e6).toFixed(2) + "T" : m >= 1e3 ? "$" + (m / 1e3).toFixed(m >= 1e4 ? 0 : 1) + "B" : "$" + m + "M"; }
  X.company = function (s) { return coBy[symKey(s)]; };
  function tied(s) { return T[s] || T[String(s).replace("-", ".")]; }
  function coRow(c) {
    return '<button type="button" class="tie co" data-sym="' + esc(tied(c.s) && !T[c.s] ? c.s.replace("-", ".") : c.s) + '"><span class="sym">' + esc(c.s) + '</span><span class="why"><b>' + esc(c.n) + "</b>" + (c.city ? " · " + esc(c.city) : "") + (c.sec ? " · " + esc(c.sec) : "") + '</span><span class="capv">' + cap(c.cap) + "</span></button>";
  }
  function coList(list, n) {
    var head = list.slice(0, n).map(coRow).join(""), rest = list.slice(n, 400);
    return '<div class="ties">' + head + (rest.length ? "<details><summary>Show " + (list.length - n) + " more</summary>" + rest.map(coRow).join("") + (list.length > 400 ? '<p class="src">The list stops at 400. Search for the rest.</p>' : "") + "</details>" : "") + "</div>";
  }
  function sectorBars(list, color) {
    var by = {}; list.forEach(function (c) { var k = c.sec || "Unclassified"; by[k] = (by[k] || 0) + 1; });
    var rows = Object.keys(by).map(function (k) { return [k, by[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 6), mx = rows.length ? rows[0][1] : 1;
    return rows.map(function (r) { return '<div class="hb" style="--c:' + color + ';grid-template-columns:150px minmax(0,1fr) auto"><span>' + esc(r[0]) + '</span><span class="tr"><i style="width:' + (r[1] / mx * 100).toFixed(1) + '%"></i></span><span class="vl num">' + r[1] + "</span></div>"; }).join("");
  }
  X.companyFacts = function (sym) {
    var c = X.company(sym); if (!c) return "";
    var f = [["Exchange", c.x], ["Country", c.c], ["Headquarters", c.city ? c.city + (c.st ? ", " + c.st : "") : null], ["Sector", c.sec], ["Industry", c.ind], ["Market value", c.cap ? cap(c.cap) + " (list snapshot)" : null]].filter(function (x) { return x[1]; });
    return '<dl class="spec facts">' + f.map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("") + "</dl>";
  };
  X.companyHTML = function (sym) {
    var c = X.company(sym); if (!c) return "";
    var where = c.st ? '<button type="button" class="btn" data-x="st:' + c.st + '">See ' + esc(c.st) + " on the map</button>" : c.c ? '<button type="button" class="btn" data-x="co:' + esc(c.c) + '">See ' + esc(c.c) + " on the map</button>" : "";
    return '<div class="tk-head"><span class="big">' + esc(c.s) + "</span><div><h2>" + esc(c.n) + '</h2><div class="sub">' + esc(c.sec || "Listed company") + "</div></div></div>" + (X.tickerTop ? X.tickerTop(c.s) : "") + (X.tickerLive ? X.tickerLive(c.s) : "") + X.companyFacts(sym) +
      '<div class="blk"><h3 class="kick">No data points tied yet</h3><p>Nothing on the map touches ' + esc(c.s) + ' yet. Data points attach on their own as feeds connect: a contract award names the company, a shipment record names the importer, a filing names the customer.</p><p class="note">The company is listed here so its page is ready the day the first data point lands.</p><div style="margin-top:12px">' + where + "</div></div>" + (X.tickerMore ? X.tickerMore(c.s) : "");
  };
  X.tkRows = function (q, filter) {
    if (filter !== "all" || !coReady) return "";
    var rows = [], n = 0;
    if (!q) CO.forEach(function (c) { if (tied(c.s)) return; n++; if (rows.length < 150) rows.push(c); });
    else { var m = []; CO.forEach(function (c, i) { if (tied(c.s)) return; var r = X.rank(q, c.s, c.n); if (r >= 0) m.push([r, i, c]); }); n = m.length; rows = m.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).slice(0, 150).map(function (x) { return x[2]; }); }
    return rows.map(function (c) { return '<tr class="tk-row' + (c.s === state.ticker ? " on" : "") + '" data-sym="' + esc(c.s) + '" tabindex="0"><td><span class="sym">' + esc(c.s) + '</span></td><td class="nm"><b>' + esc(c.n) + "</b>" + esc(c.sec || "") + '</td><td class="r mono num" style="color:var(--dim)">0</td><td class="r"><span class="capv">' + cap(c.cap) + "</span></td></tr>"; }).join("") +
      (n > rows.length ? '<tr><td colspan="4" class="nm" style="padding:12px 10px">Showing ' + rows.length + " of " + fmt(n) + " more listed companies. Type in the filter to narrow.</td></tr>" : "");
  };
  X.search = function (q, hits) {
    (X.stateFeat || []).forEach(function (f) { var n = f.properties.name; if (n.toLowerCase().indexOf(q) === 0) hits.push(["State", n, "x", "st:" + X.POSTAL[n], 2.3]); });
    (X.worldFeat || []).forEach(function (f) { var n = cname(f); if (q.length > 2 && n.toLowerCase().indexOf(q) === 0) hits.push(["Country", n, "x", "co:" + n, 2.4]); });
    /* every listed company is weighed, and the best answers are kept: the list is in order of size, which is the tie-break */
    var best = []; CO.forEach(function (c, i) { if (tied(c.s)) return; var r = X.rank(q, c.s, c.n); if (r >= 0) best.push([r, i, c]); });
    best.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1]; }).slice(0, 6).forEach(function (b) { hits.push(["Listed", b[2].s + " · " + b[2].n, "sym", b[2].s, b[0] + .1]); });
  };

  /* ================= states and countries ================= */
  function cname(f) { var n = f.properties.name; return n === "United States of America" ? "United States" : n; }
  function contains(feats, ll) { for (var i = 0; i < feats.length; i++) if (d3.geoContains(feats[i], ll)) return feats[i]; return null; }
  function near(feats, ll) { var f = contains(feats, ll); if (f) return f; var o = [[.15, 0], [-.15, 0], [0, .15], [0, -.15], [.3, .3], [-.3, .3], [.3, -.3], [-.3, -.3]]; for (var i = 0; i < o.length && !f; i++) f = contains(feats, [ll[0] + o[i][0], ll[1] + o[i][1]]); return f; }
  X.onGeo = function () {
    var sf = X.stateFeat || [], wf = X.worldFeat || [];
    P.forEach(function (p) {
      if (!p.stName && sf.length && p.ll[0] < -66 && p.ll[0] > -180 && p.ll[1] > 18) { var f = near(sf, p.ll); if (f) p.stName = f.properties.name; }
      if (!p.country && wf.length) { var c = near(wf, p.ll); if (c) p.country = cname(c); }
    });
  };
  X.onGeo();
  function regionAt(ll, rel) {
    if (!ll) return null;
    if (rel >= 2.2) { var s = contains(X.stateFeat || [], ll); if (s) return { kind: "state", name: s.properties.name, f: s }; }
    var c = contains(X.worldFeat || [], ll); return c ? { kind: "country", name: cname(c), f: c } : null;
  }
  function setRegion(r, fly) {
    state.region = r; state.ship = null; state.sel = null; state.cluster = null;
    $("#region").setAttribute("d", X.path(r.f) || "");
    X.renderCard();
    if (fly) { var b = d3.geoBounds(r.f); if (b[0][0] > b[1][0] || r.name === "United States") X.go(X.boundsT(r.name === "United States" ? [[-125.5, 24], [-66.5, 49.8]] : [[-180, b[0][1]], [180, b[1][1]]]), 800); else X.go(X.boundsT(b), 800); } else X.draw();
  }
  X.clear = function () { state.ship = null; state.region = null; var r = $("#region"); if (r) r.setAttribute("d", ""); };
  var ST_ADDS = ["State GDP and growth", "Jobs and unemployment", "Population and income", "Energy output and prices", "Crops and livestock", "Federal awards by county", "Ports and trade", "Building permits", "Power grid load", "Storms and disasters", "Every listed company, not only the S&P 500"];
  var CO_ADDS = ["GDP, inflation and rates", "Trade by product and partner", "Companies on its own exchanges", "Central bank decisions", "Government contract awards", "Ports and shipping", "Energy output", "Sanctions and export controls", "News events pinned to places"];
  /* what a panel still has to add: anything a live source now covers comes off the list */
  function still(list, kind, name, ab) { var have = X.regionHas ? X.regionHas(kind, name, ab) : []; return list.filter(function (x) { return have.indexOf(x) < 0; }); }
  function minis(a) { return '<div class="minis">' + a.map(function (x) { return "<div><b class=\"num\">" + x[0] + "</b><span>" + x[1] + "</span></div>"; }).join("") + "</div>"; }
  function ptsHTML(pts, empty) { return '<div class="sec"><h3 class="kick">Data points here</h3>' + (pts.length ? pts.sort(function (a, b) { return (b.hot ? 1 : 0) - (a.hot ? 1 : 0); }).map(function (p) { return X.pointRow(p.id); }).join("") : '<p class="note">' + empty + "</p>") + "</div>"; }
  function awardSum(pts) { var u = 0; pts.forEach(function (p) { if (p.hot && p.usd) u += p.usd; }); return u ? (u >= 1000 ? "$" + (u / 1000).toFixed(1) + "B" : "$" + Math.round(u) + "M") : "$0"; }
  function stateHTML(r) {
    var ab = X.POSTAL[r.name], list = coState[ab] || [], pts = P.filter(function (p) { return p.stName === r.name; }), live = pts.filter(function (p) { return p.hot; }).length;
    return '<div class="card"><div class="card-top"><span class="kick">State</span><span class="when">' + ab + "</span></div><h2>" + esc(r.name) + "</h2>" +
      minis([[coReady ? list.length : "...", "S&amp;P 500 companies based here"], [live, "live data points"], [awardSum(pts), "in awards on the map"]]) + (X.regionFacts ? X.regionFacts("state", r.name, ab) : "") +
      ptsHTML(pts, "No data points in " + esc(r.name) + " yet. They appear as feeds connect.") +
      '<div class="sec"><h3 class="kick">Listed companies based here</h3>' + (list.length ? sectorBars(list, "#49D7FF") + '<div style="height:8px"></div>' + coList(list, 8) : '<p class="note">' + (coReady ? "No S&amp;P 500 company is based here. Smaller listed companies arrive with the SEC feed." : "Loading the company list.") + "</p>") +
      '<p class="src">S&amp;P 500 members only for now, from a public list. The SEC feed adds every listed company in the state.</p></div>' + "</div>";
  }
  /* one market's list: the first rows, the rest behind a filter, at most 400 drawn at a time */
  function abRows(rows) { return rows.map(function (r) { return '<div class="tie co"><span class="sym">' + esc(r[0]) + '</span><span class="why"><b>' + esc(r[1]) + "</b></span></div>"; }).join(""); }
  function abMatch(rows, q) { q = String(q || "").trim().toLowerCase(); if (!q) return rows; return rows.filter(function (r) { return r[0].toLowerCase().indexOf(q) === 0 || r[1].toLowerCase().indexOf(q) >= 0; }); }
  function abroadHTML(name) {
    return (ABROAD[name] || []).map(function (m, i) {
      return '<div class="sec"><h3 class="kick">Listed on ' + esc(m.market) + "</h3>" + minis([[fmt(m.count), "companies"]]) +
        '<input type="search" class="ab-q" data-ab="' + esc(name) + "|" + i + '" placeholder="Filter by name or ticker" aria-label="Filter ' + esc(m.market) + ' companies" style="width:100%;margin:8px 0">' +
        '<div class="ties ab-list">' + abRows(m.rows.slice(0, 8)) + (m.rows.length > 8 ? '<p class="src">Showing 8 of ' + fmt(m.rows.length) + ". Type in the filter to find the rest.</p>" : "") + "</div>" +
        '<p class="src">Ticker and name from OpenFIGI, refreshed weekly' + (m.partial ? ". OpenFIGI stops at 15,000 results, so this list is not complete" : "") + ". No prices or market values yet.</p></div>";
    }).join("");
  }
  document.addEventListener("input", function (e) {
    var el = e.target; if (!el || !el.classList || !el.classList.contains("ab-q")) return;
    var k = String(el.getAttribute("data-ab") || "").split("|"), m = (ABROAD[k[0]] || [])[Number(k[1])], box = el.nextElementSibling; if (!m || !box) return;
    var hits = abMatch(m.rows, el.value), n = el.value.trim() ? 400 : 8;
    box.innerHTML = abRows(hits.slice(0, n)) + (hits.length > n ? '<p class="src">Showing ' + n + " of " + fmt(hits.length) + ". Type more to narrow.</p>" : hits.length ? "" : '<p class="note">No company matches.</p>');
  });
  function countryHTML(r) {
    var us = r.name === "United States", list = coCountry[r.name] || [], pts = P.filter(function (p) { return p.country === r.name; }), live = pts.filter(function (p) { return p.hot; }).length;
    var home = (ABROAD[r.name] || []).reduce(function (n, m) { return n + m.count; }, 0);
    return '<div class="card"><div class="card-top"><span class="kick">Country</span></div><h2>' + esc(r.name) + "</h2>" +
      minis((us || !home ? [] : [[fmt(home), "companies on its own exchanges"]]).concat([[coReady ? fmt(list.length) : "...", us ? "companies on US exchanges" : "companies listed in the US"], [live, "live data points"]])) + (X.regionFacts ? X.regionFacts("country", r.name) : "") +
      (us ? '<p class="note">Zoom in and select a state for its companies and data points.</p>' : "") +
      ptsHTML(pts, "No data points in " + esc(r.name) + " yet. They appear as feeds connect.") +
      (us ? "" : abroadHTML(r.name)) +
      '<div class="sec"><h3 class="kick">' + (us ? "Largest listed companies" : "Companies from here listed in the US") + "</h3>" + (list.length ? sectorBars(list, "#49D7FF") + '<div style="height:8px"></div>' + coList(list, 8) : '<p class="note">' + (coReady ? (home ? "None on US exchanges." : abroadReady ? "None on US exchanges, and its own exchanges are not covered yet." : "None on US exchanges. Companies on its own exchanges arrive with the listings feed.") : "Loading the company list.") + "</p>") +
      '<p class="src">US exchange listings only, from a public list snapshot. Country labels come from that list and some are out of date.</p></div>' + "</div>";
  }


  /* ================= ships ================= */
  var cv = $("#shipc"), ctx = cv.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1);
  /* Five states. On the live site only real positions are ever drawn:
       wait  nothing asked for yet            live  the feed is sending
       held  the feed dropped; every ship stays at the last position it sent, drawn dimmer and marked with its time
       off   nothing recent enough to show, so no ships
     "sim" is the made-up fleet for the preview that has no server behind it. The live site never uses it. */
  var served = !!window.KARASU_PLAN;
  var fleet = [], mode = served ? "wait" : "sim", liveInfo = null, liveNote = "", offSince = 0, SIMX = 60, T0 = Date.now(), lanes = [];
  var COL = { Tanker: "#FF6FB6", Cargo: "#49D7FF" }, GREY = "#8F8BA3";
  var ENDS = [["the Persian Gulf", "Tokyo Bay"], ["the Gulf of Oman", "Rotterdam"], ["the Gulf of Oman", "Northwest Europe"], ["the mid-Atlantic", "Houston"], ["Novorossiysk", "the Mediterranean"], ["Houston", "the Pacific"], ["the Pacific", "Tokyo Bay"], ["the Florida Straits", "the English Channel"], ["Shanghai", "the North Pacific"], ["the North Pacific", "Los Angeles"]];
  function rng(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function bearing(a, b) { var r = Math.PI / 180, y = Math.sin((b[0] - a[0]) * r) * Math.cos(b[1] * r), x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r); return (Math.atan2(y, x) / r + 360) % 360; }
  function pad3(n) { return ("00" + n).slice(-3); }
  function buildSim() {
    var r = rng(11), out = [], n = 0;
    lanes = K.lanes.map(function (ln, i) { var seg = [], tot = 0; for (var j = 0; j < ln.length - 1; j++) { var nm = d3.geoDistance(ln[j], ln[j + 1]) * 3440.07; seg.push({ a: ln[j], b: ln[j + 1], nm: nm, at: tot, brg: bearing(ln[j], ln[j + 1]) }); tot += nm; } return { seg: seg, nm: tot, ends: ENDS[i] || ["port", "port"], oil: i < 5 }; });
    lanes.forEach(function (L, li) {
      var c = Math.max(6, Math.round(L.nm / 150));
      for (var i = 0; i < c; i++) {
        var tanker = r() < (L.oil ? .72 : .18); n++;
        out.push({ id: "sim-" + n, sim: true, name: "SIM " + (tanker ? "TANKER " : "CARGO ") + pad3(n), type: tanker ? "Tanker" : "Cargo", lane: li, d0: r() * 2 * L.nm, off: (r() + r() - 1) * .32, sog: tanker ? 10.5 + r() * 4 : 14 + r() * 6, draught: tanker ? 8 + r() * 13 : 9 + r() * 6, len: Math.round(tanker ? 180 + r() * 153 : 200 + r() * 200), beam: Math.round(tanker ? 32 + r() * 28 : 32 + r() * 29), nav: 0 });
      }
    });
    return out;
  }
  function simPos(s, now) {
    if (s.lane === undefined) return;
    var L = lanes[s.lane], h = (now - T0) / 3.6e6 * (X.reduce ? 0 : SIMX), ph = (s.d0 + s.sog * h) % (2 * L.nm), fwd = ph <= L.nm, d = fwd ? ph : 2 * L.nm - ph, g = L.seg[L.seg.length - 1];
    for (var i = 0; i < L.seg.length; i++) if (d <= L.seg[i].at + L.seg[i].nm) { g = L.seg[i]; break; }
    var f = Math.min(1, (d - g.at) / g.nm), lat = g.a[1] + (g.b[1] - g.a[1]) * f, th = g.brg * Math.PI / 180;
    s.lat = lat - s.off * Math.sin(th); s.lon = g.a[0] + (g.b[0] - g.a[0]) * f + s.off * Math.cos(th) / Math.max(.3, Math.cos(lat * Math.PI / 180));
    s.cog = fwd ? g.brg : (g.brg + 180) % 360; s.dest = L.ends[fwd ? 1 : 0];
  }
  /* While the feed is down nobody is hearing any ship, so silence is measured to the feed's last message, not to now. */
  function feedNow() { return mode === "held" && liveInfo ? liveInfo.at : Date.now(); }
  /* Time between two moments when the feed itself was away. A ship is not silent for hours nobody was listening. */
  function away(from, to) { var g = (liveInfo && liveInfo.gaps) || [], t = 0; for (var i = 0; i < g.length; i++) { var a = Math.max(from, g[i][0]), b = Math.min(to, g[i][1]); if (b > a) t += b - a; } return t; }
  function isQuiet(s) { if (s.quiet) return true; if (s.sim || !s.ts) return false; var t = feedNow(); return t - s.ts - away(s.ts, t) > 6 * 3.6e6; }
  /* A position counts as live while it is fresh. Past ten minutes it is the last known position, whatever the feed is doing. */
  var skew = 0; /* this device's clock against the server's, measured on each live answer, so a wrong clock here cannot age the ships */
  function isFresh(s) { return mode === "live" && s.ts && Date.now() - skew - s.ts < 6e5; }
  /* Where a ship sits on the base map, and which way it points, worked out once when it arrives: a frame only scales and shifts. */
  function place(s) { var b = proj([s.lon, s.lat]); s.px = b[0]; s.py = b[1]; var a = ((s.hdg != null && s.hdg < 360 ? s.hdg : s.cog) || 0) * Math.PI / 180; s.ca = Math.cos(a); s.sa = Math.sin(a); s.q = isQuiet(s); }
  /* one bucket per kind, drawn back to front: the rest, then cargo ships, then tankers */
  var SEEN = [], listable = false;
  var G = [{ c: COL.Tanker, a: .95, d: 2.4, dot: [], still: [], move: [] }, { c: COL.Cargo, a: .95, d: 2.4, dot: [], still: [], move: [] }, { c: GREY, a: .62, d: 1.9, dot: [], still: [], move: [] }];
  function drawShips() {
    var t = state.t, d = X.dims(); if (!t || !d.W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, d.W, d.H);
    var st = $("#shipstat");
    if (!state.ships || state.view !== "map") { if (st) st.hidden = true; return; }
    var rel = t.k / d.k0, now = Date.now(), n = 0, k = t.k, tx = t.x, ty = t.y, R = d.W + 8, B = d.H + 8, dots = rel < 2.2, sz = rel < 6 ? 3.4 : rel < 16 ? 4.8 : 6.2, dim = mode === "held" ? .5 : 1, pass = X.shipPass, selId = state.ship ? state.ship.id : null, i, j, s, g, x, y;
    SEEN.length = 0;
    for (i = 0; i < fleet.length; i++) {
      s = fleet[i]; if (s.sim) { simPos(s, now); place(s); }
      if (pass && !pass(s)) { s.vis = false; continue; }
      x = s.px * k + tx; y = s.py * k + ty; s.sx = x; s.sy = y;
      if (s.vis = x > -8 && x < R && y > -8 && y < B) SEEN.push(s);
    }
    n = SEEN.length;
    /* a ship gets its arrow or ring once there are few enough in view to read them: a crowd is drawn as dots at any zoom below 8x */
    if (!dots && n > 2400 && rel < 8) dots = true;
    for (i = 0; i < n; i++) { s = SEEN[i]; g = s.type === "Tanker" ? G[0] : s.type === "Cargo" ? G[1] : G[2]; if (dots && s.id !== selId) g.dot.push(s); else if (s.sog < .5) g.still.push(s); else g.move.push(s); }
    var r = sz * .55, a1 = sz * 1.25, b1 = sz * .7, c1 = sz * .85, e1 = sz * .45, quiet = [], names = [], sel = null;
    for (var gi = 2; gi >= 0; gi--) {
      g = G[gi]; var al = g.a * dim, h = g.d / 2; ctx.fillStyle = g.c; ctx.strokeStyle = g.c;
      if (g.dot.length) { ctx.globalAlpha = al; ctx.beginPath(); for (j = 0; j < g.dot.length; j++) { s = g.dot[j]; ctx.rect(s.sx - h, s.sy - h, g.d, g.d); } ctx.fill(); }
      if (g.still.length) { ctx.beginPath(); for (j = 0; j < g.still.length; j++) { s = g.still[j]; ctx.moveTo(s.sx + r, s.sy); ctx.arc(s.sx, s.sy, r, 0, 6.2832); } ctx.globalAlpha = al * .37; ctx.fill(); ctx.globalAlpha = al; ctx.lineWidth = 1.2; ctx.stroke(); }
      if (g.move.length) {
        ctx.globalAlpha = al; ctx.beginPath();
        for (j = 0; j < g.move.length; j++) { s = g.move[j]; x = s.sx; y = s.sy; var ca = s.ca, sa = s.sa; ctx.moveTo(x + a1 * sa, y - a1 * ca); ctx.lineTo(x + b1 * ca - c1 * sa, y + b1 * sa + c1 * ca); ctx.lineTo(x - e1 * sa, y + e1 * ca); ctx.lineTo(x - b1 * ca - c1 * sa, y - b1 * sa + c1 * ca); ctx.closePath(); }
        ctx.fill();
      }
      if (!dots) for (var pass2 = 0; pass2 < 2; pass2++) { var L = pass2 ? g.move : g.still; for (j = 0; j < L.length; j++) { s = L[j]; if (s.q) quiet.push(s); if (s.id === selId) sel = s; else if (rel >= 14 && names.length < 36 && s.name) names.push(s); } }
      else if (selId) { for (j = 0; j < g.still.length; j++) if (g.still[j].id === selId) sel = g.still[j]; for (j = 0; j < g.move.length; j++) if (g.move[j].id === selId) sel = g.move[j]; }
      g.dot.length = g.still.length = g.move.length = 0;
    }
    ctx.globalAlpha = 1;
    if (quiet.length) { ctx.strokeStyle = "#E8C77F"; ctx.lineWidth = 1.3; ctx.beginPath(); for (j = 0; j < quiet.length; j++) { s = quiet[j]; ctx.moveTo(s.sx + sz + 3.5, s.sy); ctx.arc(s.sx, s.sy, sz + 3.5, 0, 6.2832); } ctx.stroke(); }
    var marked = 0; ctx.strokeStyle = "#FFB347"; ctx.lineWidth = 1.4; ctx.beginPath(); for (i = 0; i < n; i++) { s = SEEN[i]; if (s.sdn || s.listed) { ctx.moveTo(s.sx + sz + 2.5, s.sy); ctx.arc(s.sx, s.sy, sz + 2.5, 0, 6.2832); ctx.moveTo(s.sx + sz + 5.5, s.sy); ctx.arc(s.sx, s.sy, sz + 5.5, 0, 6.2832); marked++; } } if (marked) ctx.stroke();
    if (sel) { ctx.strokeStyle = "#E4E2EC"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(sel.sx, sel.sy, sz + 6, 0, 6.2832); ctx.stroke(); if (sel.name) names.unshift(sel); }
    if (names.length) { ctx.font = "500 11px 'JetBrains Mono', monospace"; ctx.lineJoin = "round"; names.forEach(function (s) { ctx.lineWidth = 3.2; ctx.strokeStyle = "#08070B"; ctx.strokeText(s.name, s.sx + sz + 9, s.sy + 4); ctx.fillStyle = "#E4E2EC"; ctx.fillText(s.name, s.sx + sz + 9, s.sy + 4); }); }
    if (st) { var line = statLine(n); if (line !== st._t) { st._t = line; st.innerHTML = line; } st.hidden = false; }
  }
  function statLine(n) {
    var more = liveInfo && liveInfo.matched > liveInfo.sent, here = more ? "showing " + fmt(n) + " of " + fmt(liveInfo.matched) + " in view" : fmt(n) + " in view";
    /* a phone has room for the count and no more */
    if (mode === "live" && window.innerWidth <= 640) return '<b style="--c:#35E08F">Ships live</b> · ' + (more ? fmt(n) + " of " + fmt(liveInfo.matched) : fmt(n)) + " in view";
    if (mode === "live") return '<b style="--c:#35E08F">Ships live</b> · ' + here + (liveInfo ? (more ? " · " : " of ") + fmt(liveInfo.total) + " tracked · updated " + ago(liveInfo.at) : "");
    if (mode === "held") return "<b>Ship feed " + (Date.now() - liveInfo.at < 6e5 ? "reconnecting" : "offline") + "</b> · last known, " + clock(liveInfo.at) + " · " + here;
    if (mode === "off") return "<b>Ship feed offline</b> · no ships shown until it returns" + (offSince ? " · last heard " + clock(offSince) : "");
    if (mode === "wait") return "<b>Ships</b> · asking the live feed";
    return "<b>Ships simulated</b> at " + SIMX + "x speed · " + n + " in view · preview only, the live site shows real ships";
  }
  /* "6:02 AM" today, "Nov 30th, 6:02 PM" for another day */
  function clock(ms) {
    var d = new Date(ms), t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), n = new Date();
    if (d.toDateString() === n.toDateString()) return t;
    var day = d.getDate(), v = day % 100, th = v > 10 && v < 14 ? "th" : ["th", "st", "nd", "rd"][day % 10] || "th";
    return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()] + " " + day + th + ", " + t;
  }
  function shipAt(x, y) { var best = null, bd = 100; for (var i = 0; i < fleet.length; i++) { var s = fleet[i]; if (!s.vis) continue; var dd = (s.sx - x) * (s.sx - x) + (s.sy - y) * (s.sy - y); if (dd < bd) { bd = dd; best = s; } } return best; }
  function ago(ms) { var s = Math.max(0, (Date.now() - ms) / 1000); return s < 90 ? Math.round(s) + " seconds ago" : s < 5400 ? Math.round(s / 60) + " minutes ago" : s < 172800 ? Math.round(s / 3600) + " hours ago" : Math.round(s / 86400) + " days ago"; }
  function span(h) { return h < 48 ? Math.round(h) + " hours" : Math.round(h / 24) + " days"; }
  /* The map holds a short row for each ship. Its full record is fetched when it is opened, and kept for the next time. */
  var known = {}, knownN = 0;
  function detail(s, then) {
    if (s.sim || !served) return;
    fetch("/api/ships/" + encodeURIComponent(s.id)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || j.error) return; for (var key in j) s[key] = j[key]; s.full = true; if (s.lat !== undefined) place(s);
      if (!known[s.id] && ++knownN > 300) { known = {}; knownN = 1; } known[s.id] = j; if (then) then(s);
    }).catch(function () { /* the card keeps what the map already knew */ });
  }
  function setShip(s) { state.ship = s; state.region = null; state.sel = null; state.cluster = null; $("#region").setAttribute("d", ""); X.renderCard(); X.draw(); detail(s, function () { if (state.ship === s) { X.renderCard(); drawShips(); } }); }
  var NAV = { 0: "Under way", 1: "At anchor", 2: "Not under command", 3: "Restricted in movement", 4: "Held by her draught", 5: "Moored", 6: "Aground", 7: "Fishing", 8: "Under sail" };
  var OIL_TIES = [["/BZ", "~", "Brent is priced off seaborne supply."], ["/CL", "~", "US crude moves with Brent."], ["FRO", "~", "Crude tanker owner. Waiting ships tighten the fleet and lift day rates."], ["DHT", "~", "Crude tanker owner. Same effect."], ["INSW", "~", "Tanker owner. Same effect."], ["STNG", "~", "Product tanker owner. Same effect."]];
  var BOX_TIES = [["ZIM", "~", "Ocean carrier. One ship says little. The count per day is the signal."], ["MATX", "~", "Ocean carrier. Same."], ["EXPD", "~", "Freight forwarder. Books the space on ships like this one."], ["UNP", "~", "Railroad. Carries the boxes inland once they land."]];
  /* a live position inside the drawn coastline is nearly always a river, canal or harbor the map does not draw */
  function inlandNote(s) {
    if (s.sim || !X.inLand) return ""; var w = X.inLand(s.lon, s.lat); if (!w) return "";
    return '<p class="simnote" style="border-style:solid">' + (w === "lake" ? "On a lake. " : "Inside the coastline: a river, canal or harbor basin. ") + "The position is the ship's own broadcast. The map draws coasts, lakes and main rivers only, so barges and ships in port can sit over land.</p>";
  }
  /* Ship registry (VesselFinder), paid members only. A record already on the server shows by itself; asking for a new
     one spends credits, so that waits for a press of "Look up registry". */
  function regFetch(s, look) {
    if (s.sim || !served || !s.imo) return;
    s.reg = { loading: true, look: Boolean(look) }; if (look) X.renderCard();
    fetch("/api/ships/" + encodeURIComponent(s.id) + "/registry" + (look ? "?look=1" : ""), { credentials: "same-origin" }).then(function (r) { return r.json().catch(function () { return { ok: false, error: "The registry could not be reached just now." }; }); }).then(function (j) {
      s.reg = j || { ok: false, error: "The registry could not be reached just now." }; if (state.ship === s) X.renderCard();
    }).catch(function () { s.reg = { ok: false, error: "The registry could not be reached just now." }; if (state.ship === s) X.renderCard(); });
  }
  function lookReg() { var s = state.ship; if (s && (!s.reg || !s.reg.loading)) regFetch(s, true); }
  function regLoad(d, m) { if (!d || !m) return null; var r = Math.min(d / m, 1.1); return { pct: Math.round(r * 100), label: r >= .85 ? "Loaded" : r >= .65 ? "Partly loaded" : "Light, likely empty or in ballast" }; }
  function regHTML(s) {
    if (s.sim || !served || !s.imo) return "";
    if (s.reg === undefined) { regFetch(s, false); return ""; }
    var g = s.reg, head = '<div class="sec"><h3 class="kick">Registry</h3>';
    if (g.loading) return g.look ? head + '<p class="note">Looking up IMO ' + esc(s.imo) + ".</p></div>" : "";
    if (g.ok && g.looked === false) return g.on ? head + '<p>Owner, manager, builder, design draught and deadweight for IMO ' + esc(s.imo) + '.</p><p style="margin-top:10px"><button type="button" class="btn" data-x="reglook">Look up registry</button></p><p class="src">VesselFinder ship registry</p></div>' : "";
    if (!g.ok) return g.off ? "" : head + '<p class="note">' + esc(g.error || "The registry could not be reached just now.") + "</p></div>";
    if (!g.rec) return head + '<p class="note">VesselFinder has no record for IMO ' + esc(s.imo) + '.</p><p class="src">VesselFinder ship registry</p></div>';
    var r = g.rec, t = function (n, u) { return n ? fmt(Math.round(n)) + (u || "") : null; }, ld = regLoad(s.draught, r.maxDraught);
    var spec = [["Owner", r.owner], ["Manager", r.manager], ["Built", r.built ? r.built + (r.builder ? ", " + r.builder : "") : r.builder], ["Deadweight", t(r.dwt, " t")], ["Gross tonnage", t(r.gt)], ["Design draught", r.maxDraught ? r.maxDraught.toFixed(1) + " m" : null], ["Containers", t(r.teu, " TEU")], ["Oil capacity", t(r.crude, " m³")], ["Gas capacity", t(r.gas, " m³")], ["Class", r.cls], ["Registry type", r.type]].filter(function (x) { return x[1]; });
    var lead = ld ? "<p><b>" + esc(ld.label) + ".</b> Draught " + s.draught.toFixed(1) + " m of a " + r.maxDraught.toFixed(1) + " m design draught, about " + ld.pct + "%. An estimate: the draught is entered by the crew and can be out of date.</p>" : r.maxDraught ? "<p>Design draught " + r.maxDraught.toFixed(1) + " m. This ship has not sent its draught, so how loaded it is cannot be told.</p>" : "";
    return head + lead + '<dl class="spec" style="margin-top:12px">' + spec.map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("") + '</dl><p class="src">VesselFinder ship registry' + (g.at ? ", record from " + new Date(g.at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "") + "</p></div>";
  }
  function shipHTML(s) {
    var now = feedNow(), held = !s.sim && !isFresh(s), layer = s.type === "Tanker" ? "energy" : "goods", quiet = isQuiet(s), still = s.sog < .5, stat = quiet ? "Silent" : still ? (NAV[s.nav] && s.nav !== 0 ? NAV[s.nav] : "Stopped") : (NAV[s.nav] || "Under way");
    var stillH = s.stillH || (s.still ? (now - s.still) / 3.6e6 : 0);
    var h = '<div class="card"><div class="card-top"><span class="lyrchip" style="--c:' + (COL[s.type] || GREY) + '">' + X.glyph(layer, true) + esc(s.sub || s.type) + '</span><span class="soonchip"' + (s.sim ? "" : held ? ' style="border-style:solid;color:var(--gold);border-color:var(--gold)"' : ' style="border-style:solid;color:var(--green);border-color:var(--green)"') + ">" + (s.sim ? "Simulated" : held ? "Last known" : "Live") + "</span>" + (X.star ? X.star("ships", s.id) : "") + '<span class="when">' + (s.sim ? "" : ago(s.ts)) + "</span></div><h2>" + esc(s.name || (s.sim || s.full ? "Unnamed ship" : "Reading its record")) + "</h2>";
    if (s.sim) h += '<p class="simnote">Simulated ship. Every value on this card is generated to show the layout. The live site shows real ships only.</p>';
    if (held && mode === "held") h += '<p class="simnote" style="border-style:solid">The ship feed is not sending right now. This ship is shown where it last reported' + (s.ts ? ", " + clock(s.ts) + " (" + ago(s.ts) + ")" : "") + ". Every detail here is as it was sent. Nothing is estimated. It updates when the feed returns.</p>";
    var what = (s.sub || s.type) + (s.len ? ", " + s.len + " m long" : "") + ". " + (still ? stat + (stillH ? " for " + span(stillH) : "") : stat + " at " + s.sog.toFixed(1) + " knots on course " + Math.round(s.cog) + "°") + (s.dest ? ", " + (still ? "listed for " : "bound for ") + esc(s.dest) : "") + "." + (s.draught ? " Draught " + s.draught.toFixed(1) + " m." : "");
    var spec = [["Status", stat], ["Speed", s.sog.toFixed(1) + " knots"], ["Course", still ? null : Math.round(s.cog) + "°"], ["Draught", s.draught ? s.draught.toFixed(2) + " m" : null], ["Destination", s.dest], ["Arrival", s.eta], ["Size", s.len ? s.len + " m by " + s.beam + " m" : null], ["Flag", s.flag], ["MMSI", s.sim ? null : s.id], ["IMO", s.imo], ["Call sign", s.callsign], ["Position", Math.abs(s.lat).toFixed(3) + "°" + (s.lat >= 0 ? "N" : "S") + " " + Math.abs(s.lon).toFixed(3) + "°" + (s.lon >= 0 ? "E" : "W")], ["Last signal", s.sim ? null : ago(s.ts)]].filter(function (x) { return x[1]; });
    h += '<div class="sec"><h3 class="kick">What we see</h3><p>' + what + '</p><dl class="spec" style="margin-top:12px">' + spec.map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("") + '</dl><p class="src">' + (s.sim ? "Simulated" : "aisstream.io ship position feed") + "</p>" + inlandNote(s) + "</div>";
    if (s.listed && s.listed.name) h += '<div class="sec sdn"><h3 class="kick">On the US sanctions list</h3><p>This ship matches a vessel on the list by its ' + esc(s.listed.by) + ": " + esc(s.listed.name) + (s.listed.program ? ", listed under " + esc(s.listed.program) : "") + '. A match by number is not proof the ship is the same one: numbers are reused and can be falsified. Check the listing before relying on it.</p><p class="src">' + esc(s.listed.source) + "</p></div>";
    else if (s.sdn) h += '<div class="sec sdn"><h3 class="kick">On the US sanctions list</h3><p class="note">Reading the listing.</p></div>';
    if (!X.paid()) return h + X.lockHTML() + "</div>";
    h += regHTML(s);
    var tk = s.type === "Tanker", read, checks;
    if (quiet) { read = X.readBox("Flagged: silent", "open", "Medium", "Days", "No position report for more than six hours. Ships go quiet for ordinary reasons, such as sailing out of range of shore stations. A ship that stays quiet near a loading port is worth a second look."); checks = ["Does it reappear, and where?", "Count the other ships nearby that went quiet in the same window.", "Check its name against the sanctions lists."]; }
    else if (still) { read = X.readBox(tk ? "Waiting" : "In port or waiting", "open", "Low", "Days", tk ? "A tanker that waits is one of two things: a cargo not yet delivered, or an empty ship queuing to load. The draught tells them apart once it is set against the ship's design draught." : "A cargo ship that waits outside a port means the port is backed up. One ship is ordinary. A growing line is a signal for the port and the retailers behind it."); checks = [tk ? (s.reg && s.reg.rec && s.reg.rec.maxDraught ? "Watch the draught against the design draught in the registry section. A rise while it waits means it is loading." : "Compare the draught with the ship's design draught." + (s.reg && s.reg.on ? " Look up its registry record above to see it." : "")) : "Count the ships waiting at the same port against the usual.", "How long has it been stopped? Days are normal, weeks are not.", "Watch for neighbours showing the same pattern."]; }
    else { read = X.readBox("Routine", "flat", "Low", "Days", "Under way toward " + (s.dest || "its next port") + ". One ship moving is ordinary traffic. The signal is in the count: how many " + (tk ? "tankers" : "cargo ships") + " pass a chokepoint each day against the usual."); checks = ["A change of destination mid-voyage is worth noting.", "A sharp drop in speed away from port can mean orders changed.", "The count through the nearest chokepoint matters more than this one ship."]; }
    h += '<div class="sec"><h3 class="kick">The read</h3>' + read + '</div><div class="sec"><h3 class="kick">How to check it</h3>' + X.checksHTML(checks) + "</div>";
    var nr = P.map(function (p) { return [p, d3.geoDistance(p.ll, [s.lon, s.lat]) * 6371]; }).filter(function (x) { return x[1] < 900; }).sort(function (a, b) { return a[1] - b[1]; }).slice(0, 3);
    if (nr.length) h += '<div class="sec"><h3 class="kick">Nearest data points</h3>' + nr.map(function (x) { return X.pointRow(x[0].id, "About " + fmt(Math.round(x[1] / 10) * 10) + " km away"); }).join("") + "</div>";
    return h + '<div class="sec"><h3 class="kick">Tied to</h3>' + X.tiesHTML(tk ? OIL_TIES : BOX_TIES) + "</div></div>";
  }

  /* the server's ships: live, or the last real positions while the feed reconnects, or none. Simulation only in the preview. */
  function bbox() {
    var d = X.dims(), t = state.t; if (!t || !d.W) return null;
    // Longitude is linear in map x (the base map is 1000 units wide), which avoids wrap-around at the date line.
    var w = Math.max(-180, Math.min(180, t.invertX(0) / 1000 * 360 - 180)), e = Math.max(-180, Math.min(180, t.invertX(d.W) / 1000 * 360 - 180));
    var s0 = proj.invert([500, t.invertY(d.H)])[1], n = proj.invert([500, t.invertY(0)])[1];
    return [w, Math.max(-85, s0), e, Math.min(85, n)].map(function (v) { return v.toFixed(3); }).join(",");
  }
  var polling = false, pollT = null, serverSeen = false, misses = 0, got = null, lastPoll = 0;
  /* what the ship filter means to the server, so the limit is spent on the ships being asked for */
  function wants() { var f = state.shipFilter; return f === "tanker" ? "&types=Tanker" : f === "cargo" ? "&types=Cargo" : f === "stopped" ? "&stopped=1" : f === "listed" ? "&listed=1" : ""; }
  function relNow() { var d = X.dims(); return state.t && d.k0 ? state.t.k / d.k0 : 1; }
  /* a new view needs no new answer while it sits inside one that already held every ship there */
  function covered(bb, q) { if (!got || !got.all || got.q !== q || Date.now() - got.at > 12000) return false; var a = bb.split(",").map(Number), b = got.box; return b[0] <= b[2] && a[0] <= a[2] && a[0] >= b[0] && a[2] <= b[2] && a[1] >= b[1] && a[3] <= b[3]; }
  function poll(force) {
    var bb = bbox(); if (!bb || polling || document.hidden) return;
    var rel = relNow(), q = wants() + (rel >= 6 ? "&names=1" : ""); if (!force && covered(bb, q)) return;
    polling = true; lastPoll = Date.now();
    fetch("/api/ships?slim=1&limit=" + (window.innerWidth <= 920 ? 2500 : 6000) + "&bbox=" + bb + q).then(function (r) { if (!r.ok) throw new Error("none"); return r.json(); }).then(function (j) {
      polling = false; serverSeen = true; misses = 0;
      if (!j.live && !j.held) {
        liveNote = j.reason || ""; offSince = j.lastAt || 0; got = null;
        if (!served) { if (mode !== "sim") { mode = "sim"; fleet = buildSim(); X.renderLayers(); } return; }
        if (mode !== "off") { mode = "off"; fleet = []; liveInfo = null; if (state.ship) { state.ship = null; X.renderCard(); } else if (X.afterCard) X.afterCard(); X.renderLayers(); }
        drawShips(); return;
      }
      var first = mode !== (j.live ? "live" : "held"), at = j.at || Date.now(), kinds = j.kinds || [], was = fleet.length; mode = j.live ? "live" : "held";
      liveInfo = { total: j.total, at: at, gaps: j.gaps || [], matched: j.matched || j.ships.length, sent: j.ships.length, by: j.by || null }; if (j.live && j.at) skew = Date.now() - j.at;
      got = { box: bb.split(",").map(Number), q: q, at: Date.now(), all: liveInfo.matched <= liveInfo.sent };
      var cur = null, open = state.ship && !state.ship.sim ? state.ship.id : null, sdn = {}, could = listable; listable = Array.isArray(j.flagged); (j.flagged || []).forEach(function (id) { sdn[id] = 1; });
      if (could !== listable && X.shipBar) X.shipBar();
      fleet = j.ships.map(function (r) {
        var s = { id: r[0], lon: r[1], lat: r[2], type: kinds[r[3]] || "Other", sog: r[4], cog: r[5], hdg: null, ts: at - r[6] * 1000, name: r[7] || "" }, kn = known[s.id];
        if (kn) { for (var key in kn) if (key !== "hdg" && (s[key] === undefined || s[key] === "")) s[key] = kn[key]; s.full = true; }
        if (sdn[s.id]) s.sdn = true; place(s); if (s.id === open) cur = s; return s;
      });
      /* the open ship stays on the map and in its card even when this answer left it out */
      if (open) { if (cur) state.ship = cur; else fleet.push(state.ship); detail(state.ship, function (s) { if (state.ship === s) { X.renderCard(); drawShips(); } }); }
      if (first || Math.abs(was - fleet.length) > 0) X.renderLayers();
      if (first) { if (state.ship) X.renderCard(); else if (X.afterCard) X.afterCard(); } drawShips();
    }).catch(function () {
      /* the page cannot reach the server: after three misses in a row what is drawn is no longer "live", it is the last we heard */
      polling = false; if (served && mode === "live" && ++misses >= 3) { mode = "held"; X.renderLayers(); if (state.ship) X.renderCard(); else if (X.afterCard) X.afterCard(); drawShips(); }
    });
  }
  function schedule() { clearTimeout(pollT); pollT = setTimeout(poll, 400); }

  X.onFit.push(function (W, H) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); });
  X.onDraw.push(function () { drawShips(); if (mode === "live" || mode === "held" || mode === "wait") schedule(); });
  X.panel = function () { return state.ship ? shipHTML(state.ship) : state.region ? (state.region.kind === "state" ? stateHTML(state.region) : countryHTML(state.region)) : ""; };
  X.layerRows = function () {
    return '<button type="button" class="lyr-row" style="--c:#E4E2EC" data-x="ships" aria-pressed="' + state.ships + '"><span class="sw"></span><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" style="flex:none"><path d="M9 2.5 L13 14 L9 12 L5 14 Z" fill="#E4E2EC"/></svg><span class="nm">Ships</span><span class="ct">' + (mode === "live" ? "live" : mode === "held" ? "last known" : mode === "off" ? "offline" : mode === "wait" ? "checking" : "simulated") + "<br>" + fmt(fleet.length) + " shown</span></button>";
  };
  X.act = function (x) {
    if (x === "reglook") { lookReg(); return; }
    if (x === "ships") { state.ships = !state.ships; if (!state.ships && state.ship) { state.ship = null; X.renderCard(); } X.renderLayers(); X.draw(); return; }
    var k = x.slice(0, 3), v = x.slice(3), f = null;
    if (k === "st:") f = (X.stateFeat || []).filter(function (s) { return X.POSTAL[s.properties.name] === v; })[0];
    else if (k === "co:") f = (X.worldFeat || []).filter(function (c) { return cname(c) === v; })[0];
    if (!f) return;
    X.show("map", true, function () { setRegion({ kind: k === "st:" ? "state" : "country", name: k === "st:" ? f.properties.name : cname(f), f: f }, true); });
  };
  var mapEl = $("#map"), tip = $("#shiptip");
  function local(e) { var r = mapEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  /* a click or hover at a point on the map, in pixels from its corner. The outline map sends them from its own layer; the street map
     takes the pointer itself and sends them through X.mapClick and X.mapHover. */
  function clickAt(m) {
    var s = state.ships ? shipAt(m[0], m[1]) : null; if (s) return setShip(s);
    var r = regionAt(proj.invert(state.t.invert(m)), state.t.k / X.dims().k0); if (r) setRegion(r, false);
  }
  function hoverAt(m) {
    var s = state.ships ? shipAt(m[0], m[1]) : null; tip.hidden = !s;
    if (s) { tip.textContent = (s.name || "Unnamed ship") + " · " + (s.sub || s.type) + (s.sog >= .5 ? " · " + s.sog.toFixed(1) + " kn" : " · stopped"); tip.style.left = Math.min(m[0] + 14, X.dims().W - 230) + "px"; tip.style.top = (m[1] + 14) + "px"; }
    return s;
  }
  X.mapClick = function (m) { if (state.t) clickAt(m); };
  X.mapHover = hoverAt;
  X.mapLeave = function () { tip.hidden = true; };
  mapEl.addEventListener("click", function (e) {
    if (e.target.closest("g.mk") || !state.t) return;
    clickAt(local(e));
  });
  mapEl.addEventListener("mousemove", function (e) {
    if (e.target.closest("g.mk")) { tip.hidden = true; return; }
    mapEl.style.cursor = hoverAt(local(e)) ? "pointer" : "";
  });
  mapEl.addEventListener("mouseleave", function () { tip.hidden = true; });
  setInterval(function () { if (mode === "sim" && state.ships && state.view === "map" && !document.hidden && !X.reduce) drawShips(); }, 120);
  /* a ship crosses a pixel of the world view in about an hour, so a wide view is refreshed less often than a close one */
  setInterval(function () { if (!(served || serverSeen) || state.view !== "map" || !state.ships) return; var rel = relNow(), gap = rel < 3 ? 45000 : rel < 8 ? 20000 : 12000; if (Date.now() - lastPoll >= gap) poll(true); }, 4000);

  /* ================= API record ================= */
  var APIS = [], keySet = null;
  var KEYL = { none: ["No key", "none"], free: ["Free key", "free"], pick: ["Decision", "pick"] }, STL = { wired: "Built, waiting for its key", planned: "To build", decision: "Decision needed" };
  X.sourcesExtra = function () {
    if (!APIS.length) return "";
    var n = { none: 0, free: 0, pick: 0 }; APIS.forEach(function (a) { n[a.key]++; });
    return '<h2 style="margin-top:40px">API record</h2><p class="lede">Every outside service the terminal and the site need, with the name of the setting each key or link goes into. Keys are added on the server in one pass. None are stored in this page.</p>' +
      X.kpisHTML([["Need no key", String(n.none), "Public data. These can be built now."], ["Need a free key", String(n.free), "A sign-up each. No cost."], ["Need a decision", String(n.pick), "Paid, or a vendor to pick."], ["Checked with the provider", String(APIS.filter(function (a) { return a.checked; }).length), "The rest are confirmed as each feed is built."]]) +
      '<div class="blk" style="padding:4px 10px;margin-top:18px"><div class="scroller"><table class="tbl"><thead><tr><th>Service</th><th>What it feeds</th><th>Key</th><th>Setting name</th><th>Status</th><th>Checked</th><th>Notes</th></tr></thead><tbody>' + APIS.map(function (a) {
        var set = keySet && keySet[a.id];
        return '<tr><td><b style="font-weight:500">' + esc(a.name) + '</b><div class="sm">' + esc(a.layer) + '</div></td><td class="sm">' + esc(a.feeds) + '</td><td><span class="keyst ' + (set ? "set" : KEYL[a.key][1]) + '">' + (set ? "Key added" : KEYL[a.key][0]) + '</span></td><td class="mn" style="font-size:11.5px">' + esc(a.env || "") + '</td><td class="sm">' + (set && a.status === "wired" && a.key !== "none" ? "Live" : a.status === "wired" && a.key === "none" ? "Built, not yet run on the server" : STL[a.status]) + '</td><td class="sm" style="white-space:nowrap">' + esc(a.checked || "") + '</td><td class="sm">' + esc(a.note) + "</td></tr>";
      }).join("") + "</tbody></table></div></div>";
  };

  /* ================= boot ================= */
  function refresh() { X.renderLayers(); X.renderCard(); if (state.view === "tickers") X.renderTicker(); if (state.view === "sources") X.renderSources(); X.draw(); }
  var lg = $("#legend"); if (lg && lg.lastElementChild) lg.lastElementChild.lastChild.textContent = "Ships. Select one for details.";
  if (!served) fleet = buildSim();
  var d0 = X.dims(); if (d0.W) { cv.width = Math.round(d0.W * dpr); cv.height = Math.round(d0.H * dpr); }
  refresh(); poll();
  fetch((window.KARASU_FILES || "") + "companies.json").then(function (r) { return r.json(); }).then(function (d) {
    /* futures carry a leading slash (/BZ, /CL, /LE), so the listed companies BZ, CL and LE keep their own pages */
    CO = d.rows.map(function (r) { var o = {}; d.fields.forEach(function (k, i) { o[k] = r[i]; }); return o; });
    CO.forEach(function (c) { coBy[c.s] = c; if (c.st) (coState[c.st] = coState[c.st] || []).push(c); if (c.c) (coCountry[c.c] = coCountry[c.c] || []).push(c); });
    coReady = true; refresh(); if (X.onCompanies) X.onCompanies();
  }).catch(function () {});
  /* the weekly listings feed. Only the live site has it: elsewhere, and before its first run, the request fails and the panel says so */
  fetch((window.KARASU_FILES || "") + "listings.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
    if (d && d.countries) { ABROAD = d.countries; refresh(); } abroadReady = true;
  }).catch(function () { abroadReady = true; });
  fetch((window.KARASU_FILES || "") + "apis.json").then(function (r) { return r.json(); }).then(function (a) { APIS = a; if (state.view === "sources") X.renderSources(); return fetch("/api/apis"); })
    .then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.set) { keySet = j.set; if (state.view === "sources") X.renderSources(); } }).catch(function () {});
  /* open a ship by its id: from the map if it is drawn, otherwise by asking the server where it is */
  function openShip(id, miss) {
    var go = function (s) { X.show("map", true, function () { setShip(s); if (s.lat !== undefined) X.flyTo({ xy: proj([s.lon, s.lat]) }, 9); }); }, s = fleet.filter(function (v) { return v.id === id; })[0];
    if (s) return go(s); if (!served || (mode !== "live" && mode !== "held")) return miss();
    fetch("/api/ships/" + encodeURIComponent(id)).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (!j || j.lat === undefined) return miss(); j.full = true; place(j); fleet.push(j); go(j); }).catch(miss);
  }
  X.ships = { fleet: function () { return fleet; }, mode: function () { return mode; }, select: setShip, open: openShip, at: shipAt, region: setRegion, clock: clock, refresh: function () { got = null; poll(true); }, listable: function () { return listable; } };
  X.companies = function () { return CO; }; X.capText = cap; X.refresh = refresh;
})();
