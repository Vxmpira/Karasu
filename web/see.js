/* The open map at /see. Draws the public data points and a thinned picture of the ships on the Karasu base map.
   Facts only: the read, the checks and the tied companies come with an account. */
(function () {
  "use strict";
  var el = document.getElementById("see-map"); if (!el) return;
  var status = document.getElementById("see-status"), card = document.getElementById("see-card"), chips = document.getElementById("see-chips");
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var SHIP = ["#FF3FA4", "#49D7FF", "#E8C77F", "#35E08F", "#FF9F45", "#8E8AA3"];
  if (!window.maplibregl || !window.KarasuBase) { status.textContent = "The map could not load in this browser. The full map is in the free account."; return; }
  var map;
  try { map = new maplibregl.Map({ container: el, style: KarasuBase.style(), center: [20, 25], zoom: 1.4, minZoom: 1, maxZoom: 9, attributionControl: { compact: true, customAttribution: "OpenFreeMap © OpenMapTiles © OpenStreetMap contributors" }, renderWorldCopies: false }); }
  catch (e) { status.textContent = "The map needs WebGL, which this browser has turned off. The full map is in the free account."; return; }
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  var layers = {}, shown = {}, ptsData = null, shipLine = "";
  function say() { status.textContent = [ptsData ? ptsData.points.length + " data points" : "", shipLine].filter(Boolean).join(" · "); }
  function open(p) {
    var lay = layers[p.layer] || [p.layer, "#ECEAF4"], next = encodeURIComponent("/map/" + p.id);
    card.innerHTML = '<button class="see-x" type="button" aria-label="Close">&times;</button><p class="meta"><span class="dot" style="background:' + esc(lay[1]) + '"></span>' + esc(lay[0]) + " · " + esc(p.when) + "</p><h2>" + esc(p.name) + "</h2>" + (p.detail ? '<p class="see-detail">' + esc(p.detail) + "</p>" : "") + "<p>" + esc(p.what) + '</p><p class="fine">' + esc(p.src) + '</p><div class="see-lock"><p>' + (p.ties ? "What this likely means, how to check it, and the " + p.ties + " compan" + (p.ties === 1 ? "y" : "ies") + " it touches" : "What this likely means and how to check it") + ' are in the read.</p><a class="btn pri" href="/signup?next=' + next + '">See the read free</a></div>';
    card.hidden = false; card.querySelector(".see-x").onclick = function () { card.hidden = true; };
  }
  map.on("load", function () {
    fetch("/api/public/points").then(function (r) { return r.json(); }).then(function (d) {
      ptsData = d; layers = d.layers || {};
      var feats = d.points.map(function (p) { return { type: "Feature", geometry: { type: "Point", coordinates: p.ll }, properties: { id: p.id, layer: p.layer, color: (layers[p.layer] || [0, "#ECEAF4"])[1], lab: p.lab } }; });
      map.addSource("pts", { type: "geojson", data: { type: "FeatureCollection", features: feats } });
      map.addLayer({ id: "pts-glow", type: "circle", source: "pts", paint: { "circle-radius": 14, "circle-color": ["get", "color"], "circle-opacity": 0.16, "circle-blur": 0.6 } });
      map.addLayer({ id: "pts", type: "circle", source: "pts", paint: { "circle-radius": 5.5, "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 1.2 } });
      map.addLayer({ id: "pts-lab", type: "symbol", source: "pts", minzoom: 2.5, layout: { "text-field": ["get", "lab"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.2], "text-anchor": "top" }, paint: { "text-color": "#ECEAF4", "text-halo-color": "#000", "text-halo-width": 1.2 } });
      var used = {}; d.points.forEach(function (p) { used[p.layer] = 1; });
      chips.innerHTML = Object.keys(used).map(function (k) { shown[k] = true; return '<button type="button" class="see-chip" aria-pressed="true" data-k="' + esc(k) + '"><span class="dot" style="background:' + esc(layers[k] ? layers[k][1] : "#ECEAF4") + '"></span>' + esc(layers[k] ? layers[k][0] : k) + "</button>"; }).join("");
      chips.onclick = function (e) {
        var b = e.target.closest(".see-chip"); if (!b) return; var k = b.dataset.k; shown[k] = !shown[k]; b.setAttribute("aria-pressed", shown[k] ? "true" : "false");
        var on = Object.keys(shown).filter(function (x) { return shown[x]; }), f = ["in", ["get", "layer"], ["literal", on]];
        ["pts", "pts-glow", "pts-lab"].forEach(function (id) { map.setFilter(id, f); });
      };
      var byId = {}; d.points.forEach(function (p) { byId[p.id] = p; });
      map.on("click", "pts", function (e) { var f = e.features && e.features[0]; if (f && byId[f.properties.id]) open(byId[f.properties.id]); });
      map.on("mouseenter", "pts", function () { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", "pts", function () { map.getCanvas().style.cursor = ""; });
      var want = new URLSearchParams(location.search).get("p"); if (want && byId[want]) { open(byId[want]); map.flyTo({ center: byId[want].ll, zoom: 4 }); }
      say();
    }).catch(function () { status.textContent = "The data points could not load. Try again in a minute."; });
    function ships() {
      fetch("/api/public/ships").then(function (r) { return r.json(); }).then(function (d) {
        if (!d.ships || !d.ships.length) { shipLine = "ships offline right now"; say(); return; }
        var fc = { type: "FeatureCollection", features: d.ships.map(function (s) { return { type: "Feature", geometry: { type: "Point", coordinates: [s[0], s[1]] }, properties: { c: SHIP[s[2]] || SHIP[5], m: s[3] } }; }) };
        if (map.getSource("ships")) map.getSource("ships").setData(fc);
        else { map.addSource("ships", { type: "geojson", data: fc }); map.addLayer({ id: "ships", type: "circle", source: "ships", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.1, 6, 2.6], "circle-color": ["get", "c"], "circle-opacity": ["case", ["==", ["get", "m"], 1], 0.85, 0.4] } }, map.getLayer("pts-glow") ? "pts-glow" : undefined); }
        shipLine = d.total.toLocaleString("en-US") + " ships " + (d.live ? "live" : "as last heard") + (d.shown < d.total ? ", " + d.shown.toLocaleString("en-US") + " shown" : "");
        say();
      }).catch(function () {});
    }
    ships(); setInterval(function () { if (!document.hidden) ships(); }, 90000);
  });
})();
