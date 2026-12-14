/* Karasu terminal, third pass: the map control bar, phone navigation, the ticker screener and the little messages.
   Loads after more.js. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.ships) return;
  var state = X.state, esc = X.esc, fmt = X.fmt, T = X.T, K = X.K;
  var $ = function (s) { return document.querySelector(s); };
  var el = function (tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html) e.innerHTML = html; return e; };

  /* ---------- one control bar for the map */
  var SHIPF = [["all", "All ships"], ["tanker", "Tankers"], ["cargo", "Cargo"], ["stopped", "Stopped"]];
  var center = $(".center"), mapwrap = $("#mapwrap");
  var bar = el("div", "mapbar");
  bar.innerHTML = '<div class="grp"><span class="lbl">View</span><div class="seg" role="group" aria-label="Map view">' + K.presets.map(function (p, i) { return '<button type="button" data-preset="' + i + '">' + esc(p[0]) + "</button>"; }).join("") + '</div><select id="mb-view" aria-label="Map view">' + K.presets.map(function (p, i) { return '<option value="' + i + '">' + esc(p[0]) + "</option>"; }).join("") + "</select></div>" +
    '<div class="grp" id="mb-shipgrp"><span class="lbl">Ships</span><div class="seg" role="group" aria-label="Ships shown">' + SHIPF.map(function (f) { return '<button type="button" data-x="sf:' + f[0] + '">' + f[1] + "</button>"; }).join("") + '</div><select id="mb-ships" aria-label="Ships shown">' + SHIPF.map(function (f) { return '<option value="' + f[0] + '">' + (f[0] === "all" ? "All ships" : "Ships: " + f[1].toLowerCase()) + "</option>"; }).join("") + "</select></div>" +
    '<div class="zoom"><button type="button" data-act="zout" aria-label="Zoom out">-</button><span id="mb-zoom">1.0x</span><button type="button" data-act="zin" aria-label="Zoom in">+</button></div>';
  center.insertBefore(bar, mapwrap);
  $("#mb-view").addEventListener("change", function () { var b = bar.querySelector('[data-preset="' + this.value + '"]'); if (b) b.click(); });
  $("#mb-ships").addEventListener("change", function () { X.act("sf:" + this.value); });
  var barKey = "";
  function syncBar() {
    var d = X.dims(), rel = state.t && d.k0 ? state.t.k / d.k0 : 1;
    /* this runs on every frame of a drag or zoom, so the page is only touched when something here changed */
    var zt = (rel < 10 ? rel.toFixed(1) : Math.round(rel)) + "x", ze = $("#mb-zoom"); if (ze.textContent !== zt) ze.textContent = zt;
    var key = state.shipFilter + "|" + state.ships; if (key === barKey) return; barKey = key;
    bar.querySelectorAll('[data-x^="sf:"]').forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.x === "sf:" + state.shipFilter); });
    $("#mb-ships").value = state.shipFilter; $("#mb-shipgrp").style.visibility = state.ships ? "" : "hidden";
  }
  X.onDraw.push(syncBar);

  /* ---------- phone: bottom tabs, search toggle, short pulse, a peek bar for what is selected */
  var ICON = { profile: '<circle cx="12" cy="8.5" r="3.7"/><path d="M4.5 20c.8-3.8 3.8-5.8 7.5-5.8s6.700 2 7.500 5.800"/>', map: '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 0v14m6-12v14"/>', tickers: '<path d="M4 19V9m5 10V5m5 14v-7m5 7V8"/>', desks: '<path d="M4 5h16v6H4zm0 9h7v5H4zm10 0h6v5h-6z"/>', sources: '<path d="M12 3c5 0 8 1.3 8 3s-3 3-8 3-8-1.3-8-3 3-3 8-3Zm-8 3v6c0 1.7 3 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3 3 8 3s8-1.3 8-3v-6"/>' };
  var nav = el("nav", "botnav"); nav.setAttribute("aria-label", "Views");
  nav.innerHTML = [["map", "Map"], ["tickers", "Tickers"], ["desks", "Desks"], ["sources", "Sources"], ["profile", "Profile"]].map(function (v) { return '<a href="#' + v[0] + '" data-view="' + v[0] + '"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[v[0]] + "</svg>" + v[1] + "</a>"; }).join("");
  document.body.appendChild(nav);
  nav.addEventListener("click", function (e) { if (e.target.closest('a[data-view="tickers"]')) document.body.classList.remove("tk-open"); window.scrollTo(0, 0); });
  function syncNav() { nav.querySelectorAll("a").forEach(function (a) { if (a.dataset.view === state.view) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); }); }
  var show0 = X.show; /* the core switches views through its own closure, so follow the hash and the draw instead */
  window.addEventListener("hashchange", function () { setTimeout(syncNav, 0); });
  document.addEventListener("click", function () { setTimeout(syncNav, 0); });
  var top = $(".top"), sb = el("button", "srchbtn", '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>');
  sb.type = "button"; sb.setAttribute("aria-label", "Search");
  top.insertBefore(sb, $(".search"));
  sb.addEventListener("click", function () { top.classList.toggle("searching"); if (top.classList.contains("searching")) $("#q").focus(); });
  $("#qres").addEventListener("click", function () { top.classList.remove("searching"); });
  var pulse = $("#pulse"), pm = el("button", "pulsemore"); pm.type = "button"; pm.textContent = "Show all six";
  pulse.parentNode.insertBefore(pm, pulse.nextSibling);
  pm.addEventListener("click", function () { var o = pulse.classList.toggle("open"); pm.textContent = o ? "Show fewer" : "Show all six"; if (state.view === "map") X.show("map"); });
  var peek = el("button", "peek"); peek.type = "button"; mapwrap.appendChild(peek);
  peek.addEventListener("click", function () { $("#cardp").scrollIntoView({ behavior: X.reduce ? "auto" : "smooth", block: "start" }); });
  function syncPeek() {
    var h = $("#cardp h2"), t = h ? h.textContent : "", sub = state.plane ? "Cargo flight" : state.ship ? "Ship" : state.region ? (state.region.kind === "state" ? "State" : "Country") : state.cluster ? "Cluster" : state.sel ? (state.sel.hot ? state.sel.detail : "Coverage at launch") : "";
    peek.hidden = !(state.sel || state.ship || state.plane || state.region || state.cluster);
    peek.innerHTML = "<span><b>" + esc(t) + "</b><small>" + esc(sub || "") + "</small></span><i>Details</i>";
  }
  var after0 = X.afterCard; X.afterCard = function (c) { if (after0) after0(c); syncPeek(); };

  /* ---------- tickers: a screener */
  var rows = null, built = -1, sortKey = "pts", sortDir = -1;
  state.tkSector = ""; state.tkFilter = "all";
  var TKF = [["all", "All"], ["pts", "With data points"], ["watch", "Watchlist"], ["futures", "Futures"]];
  function build() {
    var co = X.companies ? X.companies() : [], seen = {}; rows = []; built = co.length;
    Object.keys(T).forEach(function (s) { var c = X.company ? X.company(s) : null, t = T[s]; seen[s.replace(".", "-")] = 1; var fut = t.g === "futures"; rows.push({ s: s, n: t.n, lab: fut ? "Futures" : t.s || (c && c.sec) || "", sec: fut ? "Futures" : (c && c.sec) || t.s || "", cap: !fut && c ? c.cap || 0 : 0, pts: X.tix[s] ? X.tix[s].length : 0, fut: fut }); });
    co.forEach(function (c) { if (!seen[c.s]) rows.push({ s: c.s, n: c.n, lab: c.sec || "", sec: c.sec || "", cap: c.cap || 0, pts: 0, fut: false }); });
  }
  function mix(s) {
    var a = X.tix[s] || [], c = { "+": 0, "-": 0, "~": 0, "0": 0 }, n = 0, col = { "+": "#35E08F", "-": "#FF7A90", "~": "#E8C77F", "0": "#6F6C80" };
    a.forEach(function (x) { if (c[x.e] !== undefined) { c[x.e]++; n++; } });
    return n ? '<span class="mix">' + ["+", "-", "~", "0"].map(function (k) { return c[k] ? '<i style="width:' + (c[k] / n * 100) + "%;background:" + col[k] + '"></i>' : ""; }).join("") + "</span>" : "";
  }
  var watched = function () { try { return (JSON.parse(localStorage.getItem("karasu-watch") || "{}").tickers) || []; } catch (e) { return []; } };
  X.watchTickers = watched;
  var lastT = null;
  X.tkList = function () {
    if (lastT !== null && lastT !== state.ticker) document.body.classList.add("tk-open"); lastT = state.ticker;
    if (!rows || built !== (X.companies ? X.companies().length : 0)) build();
    var q = (state.tkQ || "").toLowerCase(), f = state.tkFilter, sec = state.tkSector, wl = X.watchList ? X.watchList().tickers : watched();
    if (!TKF.some(function (t) { return t[0] === f; })) f = state.tkFilter = "all";
    var list = rows.filter(function (r) { return (f === "all" || (f === "pts" && r.pts > 0) || (f === "watch" && wl.indexOf(r.s) >= 0) || (f === "futures" && r.fut)) && (!sec || r.sec === sec) && (!q || r.s.toLowerCase().replace("/", "").indexOf(q.replace("/", "")) === 0 || r.n.toLowerCase().indexOf(q) >= 0); });
    list.sort(function (a, b) { var d = sortKey === "s" ? a.s.localeCompare(b.s) : (a[sortKey] - b[sortKey]); return d * sortDir || b.pts - a.pts || b.cap - a.cap || a.s.localeCompare(b.s); });
    var secs = {}; rows.forEach(function (r) { if (r.sec) secs[r.sec] = (secs[r.sec] || 0) + 1; });
    var opts = Object.keys(secs).sort(function (a, b) { return secs[b] - secs[a]; }).slice(0, 24);
    $("#tk-filters").innerHTML = TKF.map(function (t) { return '<button type="button" class="fchip" data-tkf="' + t[0] + '" aria-pressed="' + (f === t[0]) + '">' + t[1] + "</button>"; }).join("") +
      '<select id="tk-sector" aria-label="Sector"><option value="">Every sector</option>' + opts.map(function (o) { return '<option value="' + esc(o) + '"' + (o === sec ? " selected" : "") + ">" + esc(o) + "</option>"; }).join("") + '</select><span class="tk-count">' + fmt(Math.min(list.length, 200)) + " of " + fmt(list.length) + "</span>";
    var th = function (k, label, cls) { return '<th class="' + (cls || "") + '"><button type="button" data-x="sort:' + k + '"' + (sortKey === k ? ' aria-sort="' + (sortDir > 0 ? "ascending" : "descending") + '"' : "") + ">" + label + "</button></th>"; };
    $("#v-tickers thead").innerHTML = "<tr>" + th("s", "Symbol") + "<th>Company</th>" + th("cap", "Market value", "r") + th("pts", "Data points", "r") + '<th class="r c-eff">Effect</th></tr>';
    $("#tk-body").innerHTML = list.slice(0, 200).map(function (r) {
      return '<tr class="tk-row' + (r.s === state.ticker ? " on" : "") + '" data-sym="' + esc(r.s) + '" tabindex="0"><td><span class="sym">' + esc(r.s) + '</span></td><td class="nm"><b>' + esc(r.n) + "</b>" + esc(r.lab) + '</td><td class="r mono num" style="color:var(--mute)">' + (r.cap ? X.capText(r.cap) : "") + '</td><td class="r mono num"' + (r.pts ? "" : ' style="color:var(--dim)"') + ">" + r.pts + '</td><td class="r c-eff">' + (X.paid() ? mix(r.s) : "") + "</td></tr>";
    }).join("") || '<tr><td colspan="5" class="nm" style="padding:18px 10px">' + (f === "watch" ? "Nothing perched here yet. Open a ticker and press Watch." : "No company matches. Try fewer letters or another sector.") + "</td></tr>";
  };
  document.addEventListener("change", function (e) { if (e.target.id === "tk-sector") { state.tkSector = e.target.value; X.tkList(); } });
  document.addEventListener("click", function (e) { if (e.target.closest("tr[data-sym], #cardp [data-sym], .qres [data-sym], #dk-body [data-sym]")) document.body.classList.add("tk-open"); }, true);
  var top0 = X.tickerTop, backBtn = '<button type="button" class="tk-back" data-x="tkback"><span aria-hidden="true">&larr;</span> All tickers</button>';
  X.tickerTop = function (s) { var h = top0 ? top0(s) : ""; return h.indexOf('<div class="tools">') === 0 ? '<div class="tools">' + backBtn + h.slice(19) : backBtn + h; };

  /* ---------- actions */
  var act0 = X.act;
  X.act = function (x, node) {
    if (x.indexOf("sort:") === 0) { var k = x.slice(5); if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = k === "s" ? 1 : -1; } X.tkList(); return; }
    if (x === "tkback") { document.body.classList.remove("tk-open"); window.scrollTo(0, 0); return; }
    var r = act0 ? act0(x, node) : undefined; if (x.indexOf("sf:") === 0 || x === "ships") syncBar(); if (x.indexOf("watch:") === 0 && state.view === "tickers") X.tkList(); return r;
  };

  /* ---------- sources: a pipeline, grouped by how close each one is to live */
  var STG0 = [["live", "Connected", "Feeding the terminal now, each on its own timer.", "var(--pink)"], ["sample", "Sampled now", "Real figures from the named source, entered by hand until its feed connects.", "var(--green)"], ["next", "Connects next", "The first automatic feeds to go live.", "var(--gold)"], ["later", "On the list", "Each one adds a layer or deepens one.", "var(--dim)"]];
  X.srcView = function () {
    /* a source moves to Connected the moment its feed is live, so the line never lists a working feed as still to come */
    var stage = function (s) { return X.liveStage ? X.liveStage(s) : s[5]; };
    var S = K.sources, n = { live: 0, sample: 0, next: 0, later: 0 }, f = state.srcFilter || "all"; S.forEach(function (s) { n[stage(s)]++; });
    var STG = STG0.filter(function (g) { return n[g[0]] > 0 || g[0] !== "live"; }); if (f === "live" && !n.live) f = "all";
    var row = function (s) { return '<div class="srcr"><div><b>' + esc(s[0]) + "</b><span>" + esc(s[2]) + '</span></div><div class="m"><span class="mono">' + esc(s[4]) + " · " + esc(s[3]) + "</span><span>" + esc(s[1]) + "</span></div></div>"; };
    return '<span class="kick">Sources</span><h2 style="margin-top:6px">Where every number comes from</h2><p class="lede">Each one is a public source that can be pinned to a place and tied to a ticker. All but one are free. Pick a stage to see only that part of the line.</p>' +
      '<div class="pipe" role="group" aria-label="Sources by stage">' + STG.map(function (g) { return '<button type="button" data-srcf="' + g[0] + '" aria-pressed="' + (f === g[0]) + '" style="flex:' + n[g[0]] + ";--c:" + g[3] + '"><b>' + n[g[0]] + "</b><span>" + g[1] + "</span></button>"; }).join("") + "</div>" +
      (f !== "all" ? '<button type="button" class="fchip" data-srcf="all" style="margin-top:10px">Show all ' + S.length + "</button>" : "") +
      STG.filter(function (g) { return f === "all" || f === g[0]; }).map(function (g) {
        return '<section class="srcg" style="--c:' + g[3] + '"><h3><i></i>' + g[1] + "<b>" + n[g[0]] + "</b></h3><p>" + g[2] + '</p><div class="srcl">' + S.filter(function (s) { return stage(s) === g[0]; }).map(row).join("") + "</div></section>";
      }).join("");
  };

  /* ---------- the API record is the owner's, not a customer's */
  var src0 = X.sourcesExtra; X.sourcesExtra = function () { return X.session && X.session() ? "" : (src0 ? src0() : ""); };

  /* ---------- little messages */
  var hr = new Date().getHours();
  var hello = hr < 5 ? "Past midnight where you are. The map keeps watch." : hr < 12 ? "Good morning. The heaviest reads are a good place to start." : hr < 17 ? "Good afternoon. The feed has the newest data points." : "Good evening. Ships do not keep office hours.";
  var NOTES = [hello, "Karasu is Japanese for crow.", "Crows remember a face for years. Karasu remembers the source.", "One stopped tanker is a ship. Twenty is a story.", "A crow looks over the whole field before it lands. Zoom out first.", "Every number here carries a date. Check it before you lean on it."];
  var note = el("span"); note.id = "st-note"; note.textContent = NOTES[0];
  var st = $(".status"), pos = $("#st-pos"); if (st && pos) st.insertBefore(note, pos);
  var ni = 0; setInterval(function () { if (document.hidden) return; ni = (ni + 1) % NOTES.length; note.textContent = NOTES[ni]; }, 22000);

  X.refresh(); syncBar(); syncNav(); syncPeek(); if (state.view === "tickers") X.renderTicker(); if (state.view === "map") X.show("map");
  /* on a phone the whole world is too small to read, so open on the busy half of it */
  if (window.innerWidth <= 920 && state.view === "map") setTimeout(function () { X.go(X.boundsT([[8, 2], [112, 50]]), 0); }, 60);
})();
