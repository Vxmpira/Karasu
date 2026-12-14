/* Karasu: cargo flights on the map, from adsb.lol through the server (see server/flights.mjs).
   The server asks adsb.lol for each freighter type in turn, so a plane's position can be several minutes old.
   Between answers each plane is moved along its last reported speed and heading, and its card says the
   position is estimated and from when. Positions are never made up: no answer, no planes.
   adsb.lol's data is under the Open Database License, which asks for a visible credit: the map and every card carry it.
   Loads after extra.js and plugs into the same hooks as the ships. Live site only; the preview shows no planes. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.state || !X.proj) return;
  var state = X.state, proj = X.proj, esc = X.esc, fmt = X.fmt;
  var $ = function (s) { return document.querySelector(s); };
  var served = !!window.KARASU_PLAN, COLOR = "#B79CFF", CAP = 25 * 60e3; /* never move a plane on more than 25 minutes past its last report */
  var LICENSE = "https://opendatacommons.org/licenses/odbl/1-0/", SOURCE = "https://www.adsb.lol/";
  var planes = [], ops = {}, info = null, skew = 0, mode = served ? "wait" : "preview", timer = null;
  state.flights = true; state.plane = null;

  /* the canvas sits over the ships' canvas and lets every pointer through, like it */
  var ship = $("#shipc"); if (!ship) return;
  var cv = document.createElement("canvas"); cv.id = "flightc"; cv.setAttribute("aria-hidden", "true");
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  ship.parentNode.insertBefore(cv, ship.nextSibling);
  var ctx = cv.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio || 1);
  var cred = document.createElement("div"); cred.className = "tilecred"; cred.id = "flightcred"; cred.hidden = true;
  cred.style.bottom = window.innerWidth <= 920 ? "22px" : "46px";
  cred.innerHTML = 'Flights <a href="' + SOURCE + '" target="_blank" rel="noopener">adsb.lol</a> <a href="' + LICENSE + '" target="_blank" rel="noopener">ODbL</a>';
  ship.parentNode.appendChild(cred);

  /* where a plane would be now, along its last speed and heading, on a sphere */
  function estimate(p, t) {
    var dt = Math.max(0, Math.min(CAP, t - p.ts)); p.est = dt;
    if (!p.gs || p.trk === null || dt < 30e3) { p.lat = p.lat0; p.lon = p.lon0; return; }
    var r = Math.PI / 180, d = p.gs * dt / 3.6e6 / 3440.065, th = p.trk * r, la = p.lat0 * r, lo = p.lon0 * r;
    var la2 = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(th));
    var lo2 = lo + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(la2));
    p.lat = la2 / r; p.lon = ((lo2 / r + 540) % 360) - 180;
  }
  /* a small plane outline, nose up, in units of its size */
  var SHAPE = [[0, -1], [.12, -.6], [.12, -.2], [.95, .2], [.95, .35], [.12, .15], [.1, .65], [.38, .85], [.38, .97], [0, .88], [-.38, .97], [-.38, .85], [-.1, .65], [-.12, .15], [-.95, .35], [-.95, .2], [-.12, -.2], [-.12, -.6]];
  var SEEN = [];
  function draw() {
    var t = state.t, d = X.dims(); if (!t || !d.W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, d.W, d.H);
    SEEN.length = 0;
    var show = state.flights && state.view === "map" && planes.length;
    cred.hidden = !(state.flights && state.view === "map" && (mode === "live" || planes.length));
    if (!show) return;
    var rel = t.k / d.k0, sz = rel < 3 ? 5 : rel < 12 ? 6.5 : 8, now = Date.now() - skew, selId = state.plane ? state.plane.hex : null, sel = null;
    ctx.fillStyle = COLOR; ctx.strokeStyle = "#08070B"; ctx.lineWidth = 1;
    for (var i = 0; i < planes.length; i++) {
      var p = planes[i]; estimate(p, now);
      var b = proj([p.lon, p.lat]), x = b[0] * t.k + t.x, y = b[1] * t.k + t.y; p.sx = x; p.sy = y;
      if (!(p.vis = x > -10 && x < d.W + 10 && y > -10 && y < d.H + 10)) continue;
      SEEN.push(p); if (p.hex === selId) sel = p;
      ctx.save(); ctx.translate(x, y); ctx.rotate((p.trk || 0) * Math.PI / 180); ctx.globalAlpha = p.est > 15 * 60e3 ? .55 : .95;
      ctx.beginPath(); for (var j = 0; j < SHAPE.length; j++) { var q = SHAPE[j]; if (j) ctx.lineTo(q[0] * sz, q[1] * sz); else ctx.moveTo(q[0] * sz, q[1] * sz); }
      ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;
    if (sel) {
      ctx.strokeStyle = "#E4E2EC"; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(sel.sx, sel.sy, sz + 6, 0, 6.2832); ctx.stroke();
      ctx.font = "500 11px 'JetBrains Mono', monospace"; ctx.lineJoin = "round"; ctx.lineWidth = 3.2; ctx.strokeStyle = "#08070B"; ctx.strokeText(sel.cs, sel.sx + sz + 9, sel.sy + 4); ctx.fillStyle = "#E4E2EC"; ctx.fillText(sel.cs, sel.sx + sz + 9, sel.sy + 4);
    }
  }
  function planeAt(m) {
    if (!state.flights || state.view !== "map") return null;
    var best = null, bd = 12 * 12;
    for (var i = 0; i < SEEN.length; i++) { var p = SEEN[i], dd = (p.sx - m[0]) * (p.sx - m[0]) + (p.sy - m[1]) * (p.sy - m[1]); if (dd < bd) { bd = dd; best = p; } }
    return best;
  }

  /* ---------- the card */
  function ago(ms) { var s = Math.max(0, ms / 1000); return s < 90 ? Math.round(s) + " seconds ago" : s < 5400 ? Math.round(s / 60) + " minutes ago" : Math.round(s / 3600) + " hours ago"; }
  function clock(ms) { return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  function opName(p) { return (ops[p.op] && ops[p.op][0]) || p.op; }
  /* "BOEING 777-200LR" -> "Boeing 777-200LR": only all-letter words change, so model names keep their capitals */
  function title(s) { return String(s).split(" ").map(function (w) { return /^[A-Z]{3,}$/.test(w) ? w.charAt(0) + w.slice(1).toLowerCase() : w; }).join(" "); }
  function planeHTML(p) {
    var now = Date.now() - skew, old = now - p.ts, moved = p.est >= 30e3 && p.gs, craft = p.desc ? title(p.desc) : p.type;
    var h = '<div class="card"><div class="card-top"><span class="lyrchip" style="--c:' + COLOR + '">' + X.glyph("goods", true) + 'Cargo flight</span><span class="soonchip" style="border-style:solid">' + (old < 120e3 ? "Live" : "Updated " + ago(old)) + "</span></div>" +
      "<h2>" + esc(p.cs) + "</h2>";
    var what = opName(p) + " flight " + p.cs + (craft ? ", " + (/^[AEIOU]/.test(craft) ? "an " : "a ") + craft : "") + (p.reg ? " (" + p.reg + ")" : "") + (p.alt !== null ? ", at " + fmt(Math.round(p.alt / 100) * 100) + " ft" : "") + (p.gs ? ", " + Math.round(p.gs) + " knots" : "") + (p.trk !== null ? " heading " + Math.round(p.trk) + "°" : "") + ".";
    var spec = [["Airline", opName(p)], ["Callsign", p.cs], ["Aircraft", craft], ["Registration", p.reg], ["Altitude", p.alt !== null ? fmt(Math.round(p.alt / 100) * 100) + " ft" : null], ["Speed", p.gs ? Math.round(p.gs) + " knots" : null], ["Heading", p.trk !== null ? Math.round(p.trk) + "°" : null], ["Last report", clock(p.ts) + " (" + ago(old) + ")"]].filter(function (x) { return x[1]; });
    h += '<div class="sec"><h3 class="kick">What we see</h3><p>' + esc(what) + "</p>" +
      (moved ? '<p class="simnote" style="border-style:solid">Position estimated. Its last report was ' + ago(old) + (old > CAP ? ". It is shown where it would have been 25 minutes after that report, at its reported speed and heading." : ". It is shown where it would be now at its reported speed and heading.") + "</p>" : "") +
      '<dl class="spec" style="margin-top:12px">' + spec.map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd>"; }).join("") + "</dl>" +
      '<p class="src">Flight data from <a href="' + SOURCE + '" target="_blank" rel="noopener">adsb.lol</a> contributors, under the <a href="' + LICENSE + '" target="_blank" rel="noopener">Open Database License</a>. Each aircraft type is refreshed about every ' + (info && info.cycleMin ? info.cycleMin : 20) + " minutes.</p></div>";
    if (!X.paid()) return h + X.lockHTML() + "</div>";
    var read = X.readBox("Routine", "flat", "Low", "Days", "One freighter in the air is ordinary traffic. The signal is the count: how many cargo flights leave the big hubs each night against the usual, and whether one airline's count moves apart from the rest.");
    var checks = ["Count this airline's planes in the air at the same hour on other nights.", "A freighter far from its usual routes can mean a charter for urgent goods.", "Set the count against the airline's own monthly traffic figures when they come out."];
    var tick = ops[p.op] && ops[p.op][1], ties = [];
    if (tick) ties.push([tick, "+", "Runs this airline."]);
    if (tick !== "FDX") ties.push(["FDX", "~", "The largest air freight network. Its nightly flight count is a read on parcel volumes."]);
    if (tick !== "UPS") ties.push(["UPS", "~", "Same, for the second network."]);
    ties.push(["EXPD", "~", "Freight forwarder. Books space on flights like this one."]);
    return h + '<div class="sec"><h3 class="kick">The read</h3>' + read + '</div><div class="sec"><h3 class="kick">How to check it</h3>' + X.checksHTML(checks) + '</div><div class="sec"><h3 class="kick">Tied to</h3>' + X.tiesHTML(ties) + "</div></div>";
  }
  function setPlane(p) {
    if (X.clear) X.clear(); state.sel = null; state.cluster = null; state.plane = p;
    X.renderCard(); X.draw();
  }

  /* ---------- hooks: the card, clearing, clicks, hover, the layer list */
  var panel0 = X.panel;
  X.panel = function () {
    if (state.plane && (state.sel || state.ship || state.region || state.cluster)) state.plane = null;
    return state.plane ? planeHTML(state.plane) : panel0 ? panel0() : "";
  };
  var clear0 = X.clear; X.clear = function () { state.plane = null; if (clear0) clear0(); };
  var click0 = X.mapClick; X.mapClick = function (m) { var p = state.t ? planeAt(m) : null; if (p) return setPlane(p); if (click0) click0(m); };
  var tip = $("#shiptip");
  function tipFor(p, m) { if (!tip) return; tip.textContent = p.cs + " · " + opName(p) + (p.alt !== null ? " · " + fmt(Math.round(p.alt / 100) * 100) + " ft" : ""); tip.style.left = Math.min(m[0] + 14, X.dims().W - 260) + "px"; tip.style.top = (m[1] + 14) + "px"; tip.hidden = false; }
  var hover0 = X.mapHover; X.mapHover = function (m) { var p = planeAt(m); if (p) { tipFor(p, m); return p; } return hover0 ? hover0(m) : null; };
  /* the outline map sends clicks straight to the ships' own listener, so planes are checked first, on the way down */
  var mapEl = $("#map");
  function local(e) { var r = mapEl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  if (mapEl) {
    mapEl.addEventListener("click", function (e) { if (!state.t || e.target.closest("g.mk")) return; var p = planeAt(local(e)); if (p) { e.stopImmediatePropagation(); setPlane(p); } }, true);
    mapEl.addEventListener("mousemove", function (e) { if (e.target.closest("g.mk")) return; var m = local(e), p = planeAt(m); if (p) { e.stopImmediatePropagation(); tipFor(p, m); mapEl.style.cursor = "pointer"; } }, true);
  }
  var rows0 = X.layerRows;
  X.layerRows = function () {
    var ct = mode === "live" ? fmt(planes.length) + " in the air" : mode === "wait" ? "starting" : mode === "off" ? "off" : "live site only";
    return (rows0 ? rows0() : "") + '<button type="button" class="lyr-row" style="--c:' + COLOR + '" data-x="flights" aria-pressed="' + state.flights + '"><span class="sw"></span><svg width="18" height="18" viewBox="-1.1 -1.1 2.2 2.2" aria-hidden="true" style="flex:none"><path fill="' + COLOR + '" d="' + SHAPE.map(function (q, i) { return (i ? "L" : "M") + q[0] + " " + q[1]; }).join("") + 'Z"/></svg><span class="nm">Cargo flights</span><span class="ct">' + ct + "</span></button>";
  };
  var act0 = X.act;
  X.act = function (x, el) {
    if (x === "flights") { state.flights = !state.flights; if (!state.flights && state.plane) { state.plane = null; X.renderCard(); } X.renderLayers(); X.draw(); if (state.flights) poll(); return; }
    return act0 ? act0(x, el) : undefined;
  };
  X.onFit.push(function (W, H) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); });
  X.onDraw.push(draw);

  /* ---------- the server's planes */
  function poll() {
    if (!served || document.hidden || !state.flights) return;
    fetch("/api/flights").then(function (r) { if (!r.ok) throw new Error("none"); return r.json(); }).then(function (j) {
      var was = mode, n = planes.length;
      if (!j.on) { mode = "off"; planes = []; if (state.plane) { state.plane = null; X.renderCard(); } }
      else {
        info = j; ops = j.ops || {}; skew = Date.now() - j.at; mode = j.planes.length || j.lastOk ? "live" : "wait";
        var open = state.plane ? state.plane.hex : null, cur = null;
        planes = j.planes.map(function (r) {
          var p = { hex: r[0], lon0: r[1], lat0: r[2], alt: r[3], gs: r[4], trk: r[5], ts: j.at - r[6] * 1000, cs: r[7], type: r[8] || "", reg: r[9] || "", desc: r[10] || "" };
          p.op = p.cs.slice(0, 3); p.lat = p.lat0; p.lon = p.lon0; if (p.hex === open) cur = p; return p;
        });
        if (open) { if (cur) { state.plane = cur; X.renderCard(); } else { state.plane = null; X.renderCard(); } }
      }
      if (was !== mode || n !== planes.length) X.renderLayers();
      draw();
    }).catch(function () { /* the planes already drawn stay until the next answer */ });
  }
  if (served) {
    poll();
    timer = setInterval(function () { if (state.view === "map") poll(); }, 60e3);
    /* an estimated position moves a little each few seconds, so the planes are redrawn between answers */
    setInterval(function () { if (planes.length && state.flights && state.view === "map" && !document.hidden) draw(); }, 4000);
    document.addEventListener("visibilitychange", function () { if (!document.hidden) poll(); });
  }
  X.flights = { refresh: poll, count: function () { return planes.length; } };
})();
