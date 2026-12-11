/* Karasu live layer: what the feeds know, written into the parts of the terminal that were typed in by hand.
   - the Energy desk's chart, positioning panel, key figures and the numbers inside its check lines
   - map points whose figure now arrives on its own, and rows in the map feed
   - the header badge and the Sources pipeline, which say what is connected
   A read is a judgment, so it is never rewritten here. Each desk read carries the date it was written.
   If a feed goes away, what it wrote goes with it. A map point or a feed row falls back to the hand-written entry it replaced.
   The Energy desk has no hand-written figures to fall back to, so it shows none: nothing here is kept past the data behind it. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.state || !X.K) return;
  var K = X.K, fmt = X.fmt, S = { series: {}, detail: {} }, F = [], sample = false;
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  function ord(n) { var v = n % 100; return n + (v > 10 && v < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"); }
  function ymd(iso) { var p = String(iso).slice(0, 10).split("-"); return { y: +p[0], m: +p[1] - 1, d: +p[2] }; }
  function dshort(iso) { var t = ymd(iso); return MON[t.m] + " " + ord(t.d); }
  function dlong(iso) { return dshort(iso) + ", " + ymd(iso).y; }
  function mon(iso) { var t = ymd(iso); return MON[t.m] + " " + t.y; }
  function two(v) { return v.toFixed(2); }
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function reading(key) { for (var i = 0; i < F.length; i++) for (var j = 0; j < F[i].readings.length; j++) if (F[i].readings[j].key === key) return { r: F[i].readings[j], s: F[i] }; return null; }
  function has(id) { return !sample && F.some(function (s) { return s.id === id; }); }
  /* "Week to Nov 20th, 2026" or "Nov 27th, 2026" -> a date, or null for a period that is not a day */
  function when(period) { var m = /([A-Z][a-z]{2}) (\d{1,2})(?:st|nd|rd|th)(?:, (\d{4}))?/.exec(period || ""); if (!m) return null; var mi = MON.indexOf(m[1]); if (mi < 0) return null; var now = new Date(), y = m[3] ? +m[3] : now.getFullYear(), d = new Date(Date.UTC(y, mi, +m[2])); if (!m[3] && d.getTime() > now.getTime() + 864e5) d = new Date(Date.UTC(y - 1, mi, +m[2])); return d; }

  /* ---------- the Energy desk ---------- */
  var desk0 = null;
  /* where a figure sits in its own year, in words, or nothing when there is too little history to say */
  function place(v, yr, weeks) { if (!yr || weeks < 26 || yr.hi <= yr.lo) return ""; var r = (v - yr.lo) / (yr.hi - yr.lo); return r <= .12 ? "close to a one-year low" : r >= .88 ? "close to a one-year high" : v > yr.avg * 1.1 ? "above the one-year average" : v < yr.avg * .9 ? "below the one-year average" : "near the one-year average"; }
  function week(chg) { return chg === null || chg === undefined ? "" : chg === 0 ? "Unchanged on the week. " : (chg > 0 ? "Up " : "Down ") + fmt(Math.abs(chg)) + " on the week. "; }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) + "." : ""; }
  function energy() {
    var d = K.desks && K.desks.energy; if (!d) return;
    if (!desk0) desk0 = copy({ checks: d.checks });
    /* the desk holds what the feeds say now and nothing else: a figure whose feed has gone is taken off, never left standing */
    d.kpis = []; d.brent = []; d.range = null; d.positioning = null; d.drivers = []; d.checks = copy(desk0.checks);
    var check = function (starts, text) { d.checks.forEach(function (c, i) { if (c.indexOf(starts) === 0) d.checks[i] = text; }); };
    var bz = S.detail["spot/BZ"], days = S.series["spot/BZ"];
    if (bz && days && days.length > 30) {
      d.brent = days.map(function (p) { return p[1]; });
      d.range = { low: bz.low, lowAt: dshort(bz.lowAt), high: bz.high, highAt: dshort(bz.highAt), avg: bz.avg, last: bz.last, from: mon(bz.from), to: mon(bz.lastAt), what: "Brent spot price", title: "Brent spot price, one year",
        note: "The daily spot price from the US Energy Information Administration, to " + dlong(bz.lastAt) + ". The dashed line is the average over the year shown. The live futures price is in the readings above." };
      var off = bz.high - bz.last, gap = (bz.last / bz.avg100 - 1) * 100, fromHigh = off > 0.005 ? "down " + two(off) + " from the " + dshort(bz.highAt) + " high" : "at its one-year high";
      d.kpis.push(["Brent spot price", two(bz.last), dshort(bz.lastAt) + ". " + cap(fromHigh)]);
      d.drivers.push(["Price", "Brent spot was " + two(bz.last) + " on " + dshort(bz.lastAt) + ", " + fromHigh + " of " + two(bz.high) + ". It sits " + Math.abs(gap).toFixed(1) + "% " + (gap >= 0 ? "above" : "below") + " its " + bz.avgDays + "-day average of " + two(bz.avg100) + "."]);
      check("Brent holding", "Brent holding its " + bz.avgDays + "-day average near " + two(bz.avg100) + ".");
    }
    var pos = S.detail["pos/CL"];
    if (pos) {
      var pl = place(pos.longs, pos.longsYear, pos.weeks), ps = place(pos.shorts, pos.shortsYear, pos.weeks);
      d.positioning = { week: "WTI crude · " + pos.week, longs: pos.longs, longsChg: pos.longsChg, shorts: pos.shorts, shortsChg: pos.shortsChg, groups: pos.groups,
        note: "Managed money in WTI crude futures in New York. Source: CFTC Commitments of Traders, " + pos.week.charAt(0).toLowerCase() + pos.week.slice(1) + "." };
      d.kpis.push(["WTI fund longs", fmt(pos.longs), week(pos.longsChg) + cap(pl)], ["WTI fund shorts", fmt(pos.shorts), week(pos.shortsChg) + cap(ps)]);
      d.drivers.push(["Positioning", "Funds hold " + fmt(pos.longs) + " longs and " + fmt(pos.shorts) + " shorts in WTI crude, " + pos.week.charAt(0).toLowerCase() + pos.week.slice(1) + "." + (pl && ps ? " Longs are " + pl + " and shorts are " + ps + "." : "")]);
      check("Shorts:", "Shorts: a jump well above " + fmt(pos.shorts) + " would mean new sellers arriving.");
    }
    /* crude in storage at the WTI delivery point, from the same weekly report that feeds the Cushing point on the map */
    var cu = sample ? null : reading("PET.W_EPC0_SAX_YCUOK_MBBL.W");
    if (cu) d.kpis.push(["Crude stored at Cushing", cu.r.text.trim(), cu.r.period + "." + (cu.r.change ? " " + cap(cu.r.change) : "")]);
  }

  /* ---------- map points whose figure now arrives on its own ---------- */
  var POINTS = [
    { id: "cushing", key: "PET.W_EPC0_SAX_YCUOK_MBBL.W", tied: ["/CL"], detail: function (r) { return r.text + " in storage"; },
      what: function (r) { return "Crude oil held at Cushing, Oklahoma, the delivery point for WTI futures, stood at " + r.text + " in the " + low(r.period) + (r.change ? ", " + r.change : "") + "."; } },
    { id: "henryhub", key: "NG.NW2_EPG0_SWO_R48_BCF.W", tied: ["/NG", "LNG"], detail: function (r) { return r.text.trim() + " in storage"; },
      what: function (r) { var sp = S.detail["spot/NG"]; return "Natural gas in storage across the lower 48 states stood at " + r.text.trim() + " in the " + low(r.period) + (r.change ? ", " + r.change : "") + "." + (sp ? " Henry Hub spot gas was " + two(sp.last) + " on " + dshort(sp.lastAt) + "." : ""); } },
    /* a monthly figure: the point carries the month, not a day */
    { id: "laredo", key: "census/imp/lrd", month: true, tied: [], detail: function (r) { return r.text + " of imports"; },
      what: function (r) { return "Goods worth " + r.text + " entered the United States through the land port at Laredo, Texas in " + r.period + (r.change ? ", " + r.change : "") + ". These are trucks and rail from Mexico, all goods, by value."; } }
  ];
  function low(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  function points() {
    var changed = false;
    POINTS.forEach(function (def) {
      var p = X.byId[def.id]; if (!p || (p.hot && !p.live)) return; /* a point someone wrote up by hand is left alone */
      var hit = sample ? null : reading(def.key), t = hit && (def.month ? /^[A-Z][a-z]+ \d{4}$/.test(hit.r.period) : when(hit.r.period));
      if (hit && t) {
        var what = def.what(hit.r); if (p.live && p.what === what) return;
        p.live = true; p.hot = true; p.when = def.month ? hit.r.period.replace(/^([A-Z][a-z]{2})[a-z]*/, "$1") : MON[t.getUTCMonth()] + " " + ord(t.getUTCDate()); p.detail = def.detail(hit.r); p.what = what; p.src = hit.s.name + " · " + low(hit.r.period); p.tied = def.tied.map(function (s) { return [s]; }); if (!p.tone) p.tone = "flat"; changed = true;
      } else if (p.live) { p.hot = false; delete p.live; changed = true; }
    });
    if (changed) { if (X.sift) X.sift(); X.draw(); X.renderLayers(); if (X.renderFeed) X.renderFeed(); }
    return changed;
  }

  /* ---------- ports, terminals and sea passages: ship traffic counted from Karasu's own ship feed ----------
     Each place the server sends is a point that fills itself: how many ships are reporting near it, by kind, and how many are
     stopped. A place with too few ships heard is not sent, and its point leaves the map: a low count can be thin coverage. */
  var trafficAt = 0, trafficBusy = false, trafficMode = "";
  function list(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]; }
  var PAST = {}; /* the last week of each counted place, kept apart from the feeds' histories so a reload of those does not drop it */
  function traffic(force) {
    if (sample || !window.KARASU_PLAN || trafficBusy || (!force && Date.now() - trafficAt < 3e5)) return; trafficBusy = true;
    fetch("/api/traffic").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      trafficBusy = false; trafficAt = Date.now(); if (!j) return;
      var seen = {}, changed = false, at = j.at || Date.now(), d = new Date(at), day = MON[d.getMonth()] + " " + ord(d.getDate()), clock = X.ships && X.ships.clock ? X.ships.clock(at) : day;
      (j.places || []).forEach(function (r) {
        var p = X.byId[r.id]; if (p && p.hot && !p.traffic) return; /* a point someone wrote up by hand is left alone */
        if (!p) { p = { id: r.id, layer: r.layer, ll: r.ll, xy: X.proj(r.ll) }; K.points.push(p); X.byId[r.id] = p; }
        seen[r.id] = 1;
        var kinds = [[r.tanker, "tanker", "tankers"], [r.cargo, "cargo ship", "cargo ships"], [r.other, "other", "others"]].filter(function (x) { return x[0]; }).map(function (x) { return fmt(x[0]) + " " + (x[0] === 1 ? x[1] : x[2]); });
        var what = fmt(r.n) + " ships are reporting within " + r.km + " km: " + list(kinds) + ". " + (r.stopped ? fmt(r.stopped) + (r.stopped === 1 ? " is stopped." : " are stopped.") : "None are stopped.");
        var had = function (v) { return v !== null && v !== undefined; };
        if (had(r.d7)) what += " At this hour a week ago the count was " + fmt(r.d7) + (had(r.d1) ? ", and a day ago " + fmt(r.d1) : "") + "."; else if (had(r.d1)) what += " At this hour a day ago the count was " + fmt(r.d1) + ".";
        if (r.hist) { PAST["traffic/" + r.id] = r.hist.map(function (n, i) { return [new Date(r.from + i * 36e5).toISOString().slice(0, 10), n]; }).filter(function (x) { return x[1] !== null; }); p.sparkKey = "traffic/" + r.id; p.sparkSay = "Ships counted each hour"; }
        var src = "Karasu ship feed, from aisstream.io positions · " + (j.held ? "the last positions before the feed dropped, " : "counted ") + clock;
        if (p.traffic && p.hot && p.what === what && p.src === src) return;
        p.name = r.name; p.lab = r.lab; p.layer = r.layer; p.km = r.km; p.traffic = true; p.live = true; p.hot = true; p.when = day; p.detail = had(r.d7) ? fmt(r.n) + " ships, " + fmt(r.d7) + " a week ago" : fmt(r.n) + " ships nearby"; p.what = what; p.src = src; p.tied = []; p.count = r.n; p.tone = "flat";
        p.liveNote = "A count of the ships whose signals reach the feed's shore stations, shown as counted. A low count can mean thin coverage, not a quiet " + (r.kind === "port" ? "port" : r.kind === "terminal" ? "terminal" : "passage") + ". No read has been written for it.";
        changed = true;
      });
      K.points.forEach(function (p) { if (p.traffic && p.hot && !seen[p.id]) { p.hot = false; delete p.live; changed = true; } });
      if (!changed) return;
      if (X.sift) X.sift(); X.draw(); X.renderLayers();
      var sel = X.state.sel; if (sel && sel.traffic) { if (!sel.hot) X.state.sel = null; X.renderCard(); }
      if (X.state.view === "desks") X.show("desks");
    }).catch(function () { trafficBusy = false; });
  }
  /* asked when the ship feed comes up, drops or returns, and every five minutes while it runs */
  setInterval(function () { if (document.hidden || !X.ships) return; var m = X.ships.mode(); if (m !== trafficMode) { trafficMode = m; if (m === "live" || m === "held" || m === "off") traffic(true); } else if (m === "live") traffic(); }, 5000);

  /* ---------- hazards: earthquakes and US weather warnings, each a point that fills itself and leaves when it is over ----------
     A strong quake is always shown. A moderate one is shown only when it is within 300 km of something already on the map.
     Weather warnings are issued for forecast zones, so a state gets one marker at its middle that lists what is in force. */
  function utc(ms) { var d = new Date(ms), h = d.getUTCHours(), m = d.getUTCMinutes(); return MON[d.getUTCMonth()] + " " + ord(d.getUTCDate()) + " at " + (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m + " UTC"; }
  function hazards() {
    if (sample || !window.d3) return; var seen = {}, changed = false, q = S.detail.quakes, al = S.detail.alerts;
    var others = K.points.filter(function (p) { return p.hot && !p.hazard; });
    function near(ll, max) { return others.map(function (p) { return [p, d3.geoDistance(p.ll, ll) * 6371]; }).filter(function (x) { return x[1] <= max; }).sort(function (a, b) { return a[1] - b[1]; }).slice(0, 4); }
    function put(id, ll, set) {
      var p = X.byId[id]; if (!p) { p = { id: id, layer: "hazards", ll: ll, xy: X.proj(ll) }; K.points.push(p); X.byId[id] = p; } seen[id] = 1;
      var sig = set.what + "|" + set.src; if (p.hot && p.sig === sig) return;
      for (var k in set) p[k] = set[k]; p.sig = sig; p.hazard = true; p.live = true; p.hot = true; p.tied = []; p.tone = "flat"; changed = true;
    }
    if (q && q.list) q.list.forEach(function (e) {
      var nr = near(e.ll, 300); if (e.mag < 5.5 && !nr.length) return;
      var d = new Date(e.t), day = MON[d.getUTCMonth()] + " " + ord(d.getUTCDate()), m = e.mag.toFixed(1);
      put("quake-" + e.id, e.ll, { name: "Magnitude " + m + " earthquake", lab: "M" + m + " quake", when: day, weight: e.mag >= 6.5 ? "High" : e.mag >= 5.5 ? "Medium" : "Low", detail: e.place || "Location not named",
        what: "A magnitude " + m + " earthquake struck " + (e.place || "here") + " on " + utc(e.t) + (e.depth !== null && e.depth !== undefined ? ", " + Math.round(e.depth) + " km deep" : "") + "." + (e.tsunami ? " A tsunami message was issued for it." : "") + (e.alert ? " The agency's impact alert for it is " + e.alert + "." : ""),
        src: "US Geological Survey · " + day, corr: nr.map(function (x) { return [x[0].id, "About " + fmt(Math.max(10, Math.round(x[1] / 10) * 10)) + " km away"]; }),
        liveNote: "Shown as the US Geological Survey located it. Size and position can be revised as more stations report. " + (nr.length ? "The points below are within 300 km. Being near is not the same as being damaged: check each one." : "Nothing on the map is within 300 km of it.") + " No read has been written for it." });
    });
    if (al && al.by && X.stateFeat && X.postal) X.stateFeat.forEach(function (f) {
      var name = f.properties.name, ab = X.postal[name], list = al.by[ab]; if (!list || !list.length) return;
      var ll = d3.geoCentroid(f), d = new Date(al.at), day = MON[d.getUTCMonth()] + " " + ord(d.getUTCDate()), top = list[0], inside = others.filter(function (p) { return d3.geoContains(f, p.ll); }).slice(0, 5);
      var parts = list.map(function (e) { return e.event + " across " + e.zones + (e.zones === 1 ? " forecast zone" : " forecast zones") + (e.ends ? ", until " + utc(e.ends) : ""); });
      put("wx-" + ab, ll, { name: "Weather warnings: " + name, lab: top.event, when: day, weight: top.sev >= 3 ? "High" : top.sev === 2 ? "Medium" : "Low", detail: list.length === 1 ? top.zones + (top.zones === 1 ? " zone" : " zones") : list.length + " kinds of warning",
        what: "In force in " + name + ": " + parts.join("; ") + ".", src: "National Weather Service · in force " + utc(al.at), corr: inside.map(function (p) { return [p.id, "In " + name]; }),
        liveNote: "Warnings are issued for forecast zones, so this marker sits at the middle of the state, not on the weather itself. " + (inside.length ? "The points below are in the state, not necessarily under the warning." : "") + " No read has been written for it." });
    });
    K.points.forEach(function (p) { if (p.hazard && p.hot && !seen[p.id]) { p.hot = false; delete p.live; changed = true; } });
    if (!changed) return;
    if (X.sift) X.sift(); X.draw(); X.renderLayers();
    var sel = X.state.sel; if (sel && sel.hazard) { if (!sel.hot) X.state.sel = null; X.renderCard(); }
  }
  X.onStates = function () { hazards(); };

  /* ---------- the map feed: the newest figure from each dated source, in with the written entries ---------- */
  var feed0 = null;
  function feed() {
    if (!X.renderFeed) return; if (!feed0) feed0 = K.feed.slice();
    var rows = feed0.map(function (f, i) { var t = when(f[0]); return { f: f, t: t ? t.getTime() : 0, i: i }; }), pointOf = {}; POINTS.forEach(function (d) { pointOf[d.key] = d.id; });
    if (!sample) F.forEach(function (s) { if (s.tier) return; s.readings.forEach(function (r) {
      var t = when(r.period); if (!t || r.quiet || !K.layers[r.desk]) return; /* trailing totals and prices are not events, and a figure needs a layer to sit in */
      var p = pointOf[r.key] && X.byId[pointOf[r.key]] && X.byId[pointOf[r.key]].live ? pointOf[r.key] : "";
      rows.push({ f: [MON[t.getUTCMonth()] + " " + ord(t.getUTCDate()), r.desk, r.label + ": " + r.text.trim() + (r.change ? ", " + r.change : ""), "flat", "Figure", p, r.sym || r.desk], t: t.getTime(), i: 1e6 });
    }); });
    rows.sort(function (a, b) { return b.t - a.t || a.i - b.i; });
    K.feed = rows.map(function (x) { return x.f; }); X.renderFeed();
  }

  /* ---------- what is connected: the header badge and the Sources pipeline ---------- */
  var STAGE = { "Trader positioning": "cftc", "Federal contract awards": "usaspending", "Oil and gas inventories": "eia", "Cattle, hogs, poultry and dairy": "nass", "Real-time exchange prices": "korvus", "Company results and filings": "sec", "Country economies": "worldbank",
    "US trade with each country": "d:trade", "Rail and truck freight": "k:RAILFRTCARLOADSD11", "Power grid load and outages": "grid", "Weather warnings": "nws", "Earthquakes": "usgs", "Central bank decisions": "bis", "Sanctions": "ofac", "Drug and device approvals": "fda", "Job openings and layoffs": "k:JTS000000000000000JOL" };
  X.liveStage = function (row) { if (row[0] === "Ship positions") return X.ships && X.ships.mode() === "live" ? "live" : row[5]; var id = STAGE[row[0]]; if (id && id.charAt(1) === ":") return !sample && (id.charAt(0) === "k" ? reading(id.slice(2)) : S.detail[id.slice(2)]) ? "live" : row[5]; return id && (has(id) || (!sample && (X.extras || []).indexOf(id) >= 0)) ? "live" : row[5]; };
  function badge() { var chip = document.querySelector(".samplechip"); if (!chip || sample || !F.length) return; var n = F.length + (X.ships && X.ships.mode() === "live" ? 1 : 0); chip.textContent = n + " live sources"; chip.title = "Sources that update on their own. Every data point names its source and its date."; }

  /* ---------- state and country panels: the latest figures for the place ---------- */
  function big(n) { var a = Math.abs(n); return a >= 1e12 ? (n / 1e12).toFixed(2) + "T" : a >= 1e9 ? (n / 1e9).toFixed(1) + "B" : a >= 1e6 ? (n / 1e6).toFixed(1) + "M" : a >= 1e3 ? Math.round(n / 1e3) + "K" : String(Math.round(n)); }
  function pct(v) { return v.toFixed(1) + "%"; }
  function facts(rows, src) { return rows.length ? '<div class="sec"><h3 class="kick">Latest figures</h3><dl class="spec facts">' + rows.map(function (r) { return "<dt>" + r[0] + "</dt><dd>" + X.esc(r[1]) + ' <span class="yr">' + X.esc(r[2]) + "</span></dd>"; }).join("") + '</dl><p class="src">' + src + "</p></div>" : ""; }
  function stateRows(ab) {
    var rows = [], j = S.detail.stateJobs && S.detail.stateJobs.by[ab], a = S.detail.stateAwards && S.detail.stateAwards.by[ab];
    if (j) rows.push(["Unemployment", pct(j.rate), j.month + (j.was !== null && j.was !== undefined && j.was !== j.rate ? ", from " + pct(j.was) + " the month before" : "")]);
    if (a) rows.push(["Federal contracts", a.text, S.detail.stateAwards.asOf + (a.perPerson ? ", about $" + fmt(Math.round(a.perPerson)) + " a person" : "")]);
    if (j && j.open) rows.push(["Job openings", fmt(j.open.n), j.open.month + (j.open.was ? ", from " + fmt(j.open.was) + " the month before" : "")]);
    if (j && j.cut) rows.push(["Layoffs in the month", fmt(j.cut.n), j.cut.month + (j.cut.was ? ", from " + fmt(j.cut.was) + " the month before" : "")]);
    var w = S.detail.alerts && S.detail.alerts.by[ab];
    if (w && w.length) rows.push(["Weather warnings", w.map(function (e) { return e.event; }).join(", "), "in force " + utc(S.detail.alerts.at)]);
    return rows;
  }
  function countryRows(name) {
    var c = S.detail.countries && S.detail.countries[name], rows = []; if (!c) return rows;
    if (c.gdp) rows.push(["Size of the economy", "$" + big(c.gdp[0]), c.gdp[1]]); if (c.growth) rows.push(["Growth in the year", pct(c.growth[0]), c.growth[1]]); if (c.inflation) rows.push(["Inflation", pct(c.inflation[0]), c.inflation[1]]);
    if (c.jobless) rows.push(["Unemployment", pct(c.jobless[0]), c.jobless[1]]); if (c.people) rows.push(["People", big(c.people[0]), c.people[1]]); if (c.trade) rows.push(["Trade, share of the economy", Math.round(c.trade[0]) + "%", c.trade[1]]);
    return rows;
  }
  /* figures that come more often than once a year: the central bank's rate, and trade with the United States */
  function yoy(now, was) { if (!was) return ""; var d = (now / was - 1) * 100; return ", " + (Math.abs(d) < .05 ? "unchanged" : (d > 0 ? "up " : "down ") + Math.abs(d).toFixed(1) + "%") + " on the year"; }
  function countryNow(name) {
    var rows = [], p = S.detail.policy && S.detail.policy.by[name], t = name !== "United States" && S.detail.trade && S.detail.trade.by[name];
    if (p) rows.push(["Central bank rate", (Math.abs(p.rate * 100 - Math.round(p.rate * 100)) < 1e-9 ? p.rate.toFixed(2) : p.rate.toFixed(3)) + "%", p.since ? (p.rate > p.was ? "raised" : "cut") + " " + dlong(p.since) : "no change since before " + dlong(p.first)]);
    if (t && t.imp) rows.push(["US imports from here", "$" + big(t.imp), S.detail.trade.month + yoy(t.imp, t.impWas)]);
    if (t && t.exp) rows.push(["US exports to here", "$" + big(t.exp), S.detail.trade.month + yoy(t.exp, t.expWas)]);
    return rows;
  }
  X.regionFacts = function (kind, name, ab) { if (sample) return ""; return kind === "state" ? facts(stateRows(ab), "Bureau of Labor Statistics, USAspending.gov and the National Weather Service. Contract dollars count work done in the state.") : facts(countryRows(name), "World Bank. Each figure is the latest year it publishes.") + facts(countryNow(name), "Bank for International Settlements and the US Census Bureau.").replace("Latest figures", "This year"); };
  X.regionHas = function (kind, name, ab) { if (sample) return []; if (kind === "state") return S.detail.stateJobs && S.detail.stateJobs.by[ab] ? ["Jobs and unemployment"] : []; return countryRows(name).length || countryNow(name).length ? ["GDP, inflation and rates"] : []; };

  /* ---------- a small history line under a figure ---------- */
  function dshort(iso) { var d = new Date(iso + "T00:00:00Z"); return MON[d.getUTCMonth()] + " " + ord(d.getUTCDate()); }
  X.spark = function (key) {
    var pts = S.series[key] || PAST[key]; if (!pts || pts.length < 8) return "";
    var v = pts.map(function (p) { return p[1]; }), lo = Math.min.apply(0, v), hi = Math.max.apply(0, v), w = 120, h = 26, n = v.length, span = hi - lo || 1;
    var d = v.map(function (y, i) { return (i ? "L" : "M") + (i / (n - 1) * w).toFixed(1) + " " + (h - 2 - (y - lo) / span * (h - 4)).toFixed(1); }).join("");
    return '<svg class="lv-sp" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" role="img" aria-label="' + X.esc("History from " + dlong(pts[0][0]) + " to " + dlong(pts[n - 1][0])) + '"><path d="' + d + '"/></svg><span class="lv-sx">' + X.esc(S.series[key] ? mon(pts[0][0]) + " to " + mon(pts[n - 1][0]) : dshort(pts[0][0]) + " to " + dshort(pts[n - 1][0])) + "</span>";
  };

  /* ---------- the Brent figure in the strip above the map follows the live price ---------- */
  function pulse() {
    var hit = sample ? null : reading("kvBZ"), b = document.querySelector("#pulse button"); if (!hit || !b) return;
    var k = b.querySelector(".kick"), v = b.querySelector(".v b"), sub = b.querySelector(".v span"); if (!k || !v || !sub) return;
    k.textContent = "Brent futures"; v.textContent = hit.r.text; sub.textContent = hit.r.change || hit.r.period; b.removeAttribute("data-point"); b.setAttribute("data-sym", "/BZ");
  }

  function apply() { energy(); points(); hazards(); feed(); badge(); pulse(); if (X.state.view === "desks" || X.state.view === "sources") X.show(X.state.view); }
  var asked = 0;
  function history() {
    if (sample || Date.now() - asked < 6e4) return; asked = Date.now();
    fetch("/api/series").then(function (r) { if (!r.ok) throw new Error("none"); return r.json(); }).then(function (j) { S = { series: j.series || {}, detail: j.detail || {} }; apply(); }).catch(function () { /* the terminal works without history */ });
  }
  (X.onFeeds = X.onFeeds || []).push(function (list, isSample) { var first = !F.length; F = list; sample = isSample; points(); feed(); badge(); pulse(); if (first || Date.now() - asked > 54e4) history(); });
  (X.onPrices = X.onPrices || []).push(function () { pulse(); });
  if (X.feeds) { F = X.feeds(); if (F.length) history(); }
})();
