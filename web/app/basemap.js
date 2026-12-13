/* Karasu base map tiles.
   A WebGL street map (MapLibre GL) under the terminal's own layers, drawn from OpenFreeMap's free vector tiles. OpenFreeMap needs no key and
   no account. It shows rivers, streams, canals, lakes, roads and towns down to street level, where the old outline map ran out at 90x.
   The tile map takes the mouse, the wheel and the fingers itself, with its own smooth zoom and the glide after a drag, and tells the
   terminal where it moved so the points, ships and labels are drawn in the same frame. Moves the terminal makes in code (fly to a point,
   the zoom buttons, the keys) go the other way, through sync().
   If the tiles or WebGL are not there, start() reports a failure and the terminal goes back to its own outline map. */
(function (window) {
  "use strict";
  var TILES = "https://tiles.openfreemap.org/planet",
    GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    ZMAX = 14, WAIT = 12000;

  var NAME = ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
  var REG = ["Noto Sans Regular"], ITAL = ["Noto Sans Italic"];
  var C = {
    land: "#15121B", water: "#071220", shore: "rgba(232,199,127,.28)", river: "#2A6496", stream: "#1F4E78",
    wlabel: "#5E93C4", road: "rgba(228,226,236,.10)", road2: "rgba(228,226,236,.16)", rail: "rgba(228,226,236,.12)",
    ferry: "rgba(94,147,196,.45)", border: "rgba(228,226,236,.28)", border4: "rgba(228,226,236,.16)", place: "rgba(228,226,236,.62)",
    halo: "#000000", wood: "rgba(60,90,60,.10)", ice: "rgba(220,230,240,.06)", wet: "rgba(42,100,150,.08)",
    lane: "rgba(255,111,182,.42)", laneGlow: "rgba(255,111,182,.10)"
  };

  /* rivers and canals from zoom 0, streams and ditches from zoom 10; ones that run dry part of the year are dashed */
  function waterway(id, classes, minzoom, color, width, dry) {
    var paint = { "line-color": color, "line-width": width };
    if (dry) paint["line-dasharray"] = ["literal", [2, 1.5]];
    return { id: id, type: "line", source: "omt", "source-layer": "waterway", minzoom: minzoom,
      filter: ["all", ["in", ["get", "class"], ["literal", classes]], ["!=", ["get", "brunnel"], "tunnel"], dry ? ["==", ["get", "intermittent"], 1] : ["!=", ["get", "intermittent"], 1]],
      layout: { "line-cap": dry ? "butt" : "round", "line-join": "round" }, paint: paint };
  }

  /* the dark look of the terminal: land, water and waterways first, everything else faint.
     lanes, when given, are the terminal's shipping lanes as GeoJSON lines. They are drawn here, by the graphics card, because the
     browser drew their dashes one by one across the whole world, and at street level that was millions of dashes on every frame. */
  function style(lanes) {
    var s = {
      version: 8,
      name: "karasu-dark",
      glyphs: GLYPHS,
      sources: { omt: { type: "vector", url: TILES } },
      layers: [
        { id: "bg", type: "background", paint: { "background-color": C.land } },
        { id: "ice", type: "fill", source: "omt", "source-layer": "landcover", filter: ["==", ["get", "class"], "ice"], paint: { "fill-color": C.ice } },
        { id: "wood", type: "fill", source: "omt", "source-layer": "landcover", minzoom: 6, filter: ["in", ["get", "class"], ["literal", ["wood", "forest"]]], paint: { "fill-color": C.wood } },
        { id: "wet", type: "fill", source: "omt", "source-layer": "landcover", minzoom: 8, filter: ["==", ["get", "class"], "wetland"], paint: { "fill-color": C.wet } },
        { id: "park", type: "fill", source: "omt", "source-layer": "park", minzoom: 8, paint: { "fill-color": C.wood } },
        { id: "water", type: "fill", source: "omt", "source-layer": "water", filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "fill-color": C.water, "fill-antialias": true } },
        { id: "water-edge", type: "line", source: "omt", "source-layer": "water", filter: ["!=", ["get", "brunnel"], "tunnel"], paint: { "line-color": C.shore, "line-width": ["interpolate", ["linear"], ["zoom"], 0, .5, 8, .8, 14, 1.1] } },
        waterway("river", ["river", "canal"], 0, C.river, ["interpolate", ["exponential", 1.4], ["zoom"], 3, .6, 8, 1.2, 12, 2.6, 14, 4.5], false),
        waterway("river-dry", ["river", "canal"], 0, C.river, ["interpolate", ["exponential", 1.4], ["zoom"], 3, .6, 8, 1.2, 12, 2.6, 14, 4.5], true),
        waterway("stream", ["stream", "drain", "ditch"], 10, C.stream, ["interpolate", ["linear"], ["zoom"], 10, .5, 14, 1.4], false),
        waterway("stream-dry", ["stream", "drain", "ditch"], 10, C.stream, ["interpolate", ["linear"], ["zoom"], 10, .5, 14, 1.4], true),
        { id: "road-minor", type: "line", source: "omt", "source-layer": "transportation", minzoom: 12, filter: ["in", ["get", "class"], ["literal", ["minor", "service", "tertiary"]]],
          layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": C.road, "line-width": ["interpolate", ["linear"], ["zoom"], 12, .5, 14, 1.4] } },
        { id: "road-mid", type: "line", source: "omt", "source-layer": "transportation", minzoom: 8, filter: ["in", ["get", "class"], ["literal", ["primary", "secondary"]]],
          layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": C.road, "line-width": ["interpolate", ["linear"], ["zoom"], 8, .4, 14, 2] } },
        { id: "road-major", type: "line", source: "omt", "source-layer": "transportation", minzoom: 5, filter: ["in", ["get", "class"], ["literal", ["motorway", "trunk"]]],
          layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": C.road2, "line-width": ["interpolate", ["linear"], ["zoom"], 5, .4, 10, 1.2, 14, 2.6] } },
        { id: "rail", type: "line", source: "omt", "source-layer": "transportation", minzoom: 9, filter: ["==", ["get", "class"], "rail"],
          paint: { "line-color": C.rail, "line-width": .8, "line-dasharray": ["literal", [3, 2]] } },
        { id: "ferry", type: "line", source: "omt", "source-layer": "transportation", minzoom: 6, filter: ["==", ["get", "class"], "ferry"],
          paint: { "line-color": C.ferry, "line-width": .8, "line-dasharray": ["literal", [2, 2]] } },
        { id: "border-state", type: "line", source: "omt", "source-layer": "boundary", minzoom: 3, filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]],
          paint: { "line-color": C.border4, "line-width": .7, "line-dasharray": ["literal", [3, 2]] } },
        { id: "border-country", type: "line", source: "omt", "source-layer": "boundary", filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
          paint: { "line-color": C.border, "line-width": ["interpolate", ["linear"], ["zoom"], 0, .6, 8, 1.2] } },
        { id: "lane-glow", type: "line", source: "lanes", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": C.laneGlow, "line-width": 7 } },
        { id: "lane", type: "line", source: "lanes", layout: { "line-join": "round" }, paint: { "line-color": C.lane, "line-width": 1, "line-dasharray": ["literal", [5, 4]] } },
        { id: "waterway-name", type: "symbol", source: "omt", "source-layer": "waterway", minzoom: 9, filter: ["in", ["get", "class"], ["literal", ["river", "canal", "stream"]]],
          layout: { "symbol-placement": "line", "text-field": NAME, "text-font": ITAL, "text-size": 11, "text-letter-spacing": .05, "symbol-spacing": 350 },
          paint: { "text-color": C.wlabel, "text-halo-color": C.halo, "text-halo-width": 1.2 } },
        { id: "water-name-line", type: "symbol", source: "omt", "source-layer": "water_name", filter: ["==", ["geometry-type"], "LineString"],
          layout: { "symbol-placement": "line", "text-field": NAME, "text-font": ITAL, "text-size": 11 },
          paint: { "text-color": C.wlabel, "text-halo-color": C.halo, "text-halo-width": 1.2 } },
        { id: "water-name", type: "symbol", source: "omt", "source-layer": "water_name", filter: ["==", ["geometry-type"], "Point"],
          layout: { "text-field": NAME, "text-font": ITAL, "text-size": ["interpolate", ["linear"], ["zoom"], 2, 10, 8, 12], "text-max-width": 8 },
          paint: { "text-color": C.wlabel, "text-halo-color": C.halo, "text-halo-width": 1.2 } },
        { id: "place-village", type: "symbol", source: "omt", "source-layer": "place", minzoom: 11, filter: ["in", ["get", "class"], ["literal", ["village", "suburb", "hamlet"]]],
          layout: { "text-field": NAME, "text-font": REG, "text-size": 10 }, paint: { "text-color": C.place, "text-halo-color": C.halo, "text-halo-width": 1.2 } },
        { id: "place-town", type: "symbol", source: "omt", "source-layer": "place", minzoom: 8, filter: ["==", ["get", "class"], "town"],
          layout: { "text-field": NAME, "text-font": REG, "text-size": 11 }, paint: { "text-color": C.place, "text-halo-color": C.halo, "text-halo-width": 1.2 } },
        { id: "place-city", type: "symbol", source: "omt", "source-layer": "place", minzoom: 4, filter: ["==", ["get", "class"], "city"],
          layout: { "text-field": NAME, "text-font": REG, "text-size": ["interpolate", ["linear"], ["zoom"], 4, 10, 10, 13], "symbol-sort-key": ["coalesce", ["get", "rank"], 99] },
          paint: { "text-color": C.place, "text-halo-color": C.halo, "text-halo-width": 1.3 } }
      ]
    };
    if (lanes) s.sources.lanes = { type: "geojson", data: lanes };
    else s.layers = s.layers.filter(function (l) { return l.source !== "lanes"; });
    return s;
  }

  /* the d3 view (a Mercator BW map units wide, moved by the zoom transform t) as a tile camera.
     A tile world is 512 px wide at zoom 0, so the zoom is log2 of the drawn world's width over 512. */
  function camera(t, W, H, BW, invert) {
    var c = invert([(W / 2 - t.x) / t.k, (H / 2 - t.y) / t.k]);
    return { center: [c[0], Math.max(-85.05, Math.min(85.05, c[1]))], zoom: Math.log(BW * t.k / 512) / Math.LN2 };
  }

  /* starts the tile map in el. Returns null when it cannot start. opts:
     BW, invert       the d3 map's width in map units and its projection's invert
     constrain        (lng, lat, zoom) -> [lng, lat, zoom] or null: the terminal's limits on the view
     onMove           (center, zoom) when a person moved the map; onGrab() when they start to
     onClick, onHover (point) in pixels from the map's corner; onLeave()
     onFail           (reason) when the tiles or WebGL fail, so the terminal can fall back
     lanes            the shipping lanes as a GeoJSON FeatureCollection of lines, drawn on the tile map */
  function start(el, opts) {
    var ml = window.maplibregl; if (!ml || !el) return null;
    var map, dead = false, gotTile = false, errs = 0, timer = null, syncing = false;
    function fail(why) { if (dead) return; dead = true; clearTimeout(timer); try { map && map.remove(); } catch (e) {} el.textContent = ""; el.style.display = "none"; if (opts.onFail) opts.onFail(why); }
    try {
      map = new ml.Map({
        container: el, style: style(opts.lanes), attributionControl: false, renderWorldCopies: false, trackResize: false,
        minZoom: -2, maxZoom: ZMAX, center: [0, 14], zoom: 1,
        dragRotate: false, pitchWithRotate: false, touchPitch: false, keyboard: false, boxZoom: false,
        pixelRatio: Math.min(2, window.devicePixelRatio || 1),
        transformConstrain: function (lngLat, zoom) {
          var r = opts.constrain ? opts.constrain(lngLat.lng, lngLat.lat, zoom) : null;
          return r ? { center: new ml.LngLat(r[0], r[1]), zoom: r[2] } : { center: lngLat, zoom: zoom };
        }
      });
      map.touchZoomRotate.disableRotation();
    } catch (e) { fail("webgl"); return null; }
    /* a person moved the map: the terminal follows, inside the same frame the tiles are painted in */
    map.on("movestart", function (e) { if (!syncing && e.originalEvent && opts.onGrab) opts.onGrab(); });
    map.on("move", function () { if (!syncing && !dead && opts.onMove) opts.onMove(map.getCenter(), map.getZoom()); });
    map.on("click", function (e) { if (opts.onClick) opts.onClick([e.point.x, e.point.y]); });
    map.on("mousemove", function (e) { if (opts.onHover) opts.onHover([e.point.x, e.point.y]); });
    map.on("mouseout", function () { if (opts.onLeave) opts.onLeave(); });
    map.on("data", function (e) { if (e.dataType === "source" && e.tile && !gotTile) { gotTile = true; clearTimeout(timer); } });
    map.on("error", function (e) {
      var m = e && e.error && String(e.error.message || e.error);
      if (/webgl/i.test(m || "")) return fail("webgl");
      if (!gotTile && ++errs >= 8) fail("tiles");
    });
    timer = setTimeout(function () { if (!gotTile) fail("tiles"); }, WAIT);
    return {
      ZMAX: ZMAX, map: map,
      alive: function () { return !dead; },
      /* a move the terminal made in code: the tiles go to the same view and are painted now, in the same frame as the terminal's layers.
         A view the tiles already show (because a person just moved them there) is left alone. */
      sync: function (t, W, H) {
        if (dead || !t || !W) return;
        var cam = camera(t, W, H, opts.BW, opts.invert), c = map.getCenter();
        if (Math.abs(cam.zoom - map.getZoom()) < 1e-6 && Math.abs(cam.center[0] - c.lng) < 1e-7 && Math.abs(cam.center[1] - c.lat) < 1e-7) return;
        syncing = true;
        try { map.jumpTo(cam); } catch (e) {}
        syncing = false;
        try { map.redraw(); } catch (e) {}
      },
      cursor: function (c) { if (!dead) map.getCanvasContainer().style.cursor = c || ""; },
      resize: function () { if (!dead) { syncing = true; try { map.resize(); } catch (e) {} syncing = false; } },
      remove: function () { opts.onFail = null; fail("removed"); }
    };
  }

  window.KarasuBase = { ZMAX: ZMAX, TILES: TILES, style: style, camera: camera, start: start };
})(window);
