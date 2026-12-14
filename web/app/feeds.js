/* Karasu live readings: the latest figure from every connected source, shown on its desk, on the ticker it
   belongs to, and together on the Sources tab. Facts with a date and a source, so both plans see them.
   Futures prices are the one source that comes in two boards: the server sends paid accounts the live one and
   free accounts the delayed one, and this page keeps whichever it was sent fresh in place.
   With no server behind it (the preview) it shows a few labeled samples so the layout can be seen. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.state) return;
  var esc = X.esc, state = X.state, F = [], sample = false;
  var SAMPLE = [
    { id: "cftc", name: "CFTC Commitments of Traders", at: Date.now() - 2 * 3.6e6, readings: [
      { label: "Funds in WTI crude futures", text: "180,000 contracts net long", change: "up 12,000 on the week", period: "Sample week", desk: "energy", sym: "/CL" },
      { label: "Funds in live cattle futures", text: "96,000 contracts net long", change: "down 4,100 on the week", period: "Sample week", desk: "livestock", sym: "/LE" }] },
    { id: "usaspending", name: "USAspending.gov", at: Date.now() - 9 * 3.6e6, readings: [
      { label: "Federal contracts to Lockheed Martin", text: "$51.2B", change: "", period: "Last 12 months", desk: "contracts", sym: "LMT" },
      { label: "Federal contracts to Huntington Ingalls", text: "$8.4B", change: "", period: "Last 12 months", desk: "contracts", sym: "HII" }] },
    { id: "eia", name: "US Energy Information Administration", at: Date.now() - 3.6e6, readings: [
      { label: "US crude oil in storage", text: "421.0M barrels", change: "down 3.1M on the week", period: "Sample week", desk: "energy", sym: "/CL" },
      { label: "US refineries running at", text: "92.3%", change: "up 1.2 points on the week", period: "Sample week", desk: "energy" }] },
    { id: "treasury", name: "US Treasury", at: Date.now() - 5 * 3.6e6, readings: [
      { label: "2-year Treasury yield", text: "3.60%", change: "down 0.02 points on the day", period: "Sample day", desk: "macro" },
      { label: "10-year Treasury yield", text: "4.21%", change: "down 0.04 points on the day", period: "Sample day", desk: "macro" }] },
    { id: "bls", name: "Bureau of Labor Statistics", at: Date.now() - 20 * 3.6e6, readings: [
      { label: "US unemployment rate", text: "4.4%", change: "up 0.1 points on the month", period: "Sample month", desk: "macro" }] },
    { id: "korvus", name: "Korvus futures feed", at: Date.now(), readings: [
      { label: "S&P 500 futures", text: "6,890.25", change: "up 0.42% on the day", period: "Sample price", desk: "macro" },
      { label: "WTI crude futures", text: "61.18", change: "down 1.20% on the day", period: "Sample price", desk: "energy", sym: "/CL" }] }];
  function ago(ms) { var m = Math.max(0, (Date.now() - ms) / 60000); return m < 2 ? "just now" : m < 90 ? Math.round(m) + " minutes ago" : m < 2880 ? Math.round(m / 60) + " hours ago" : Math.round(m / 1440) + " days ago"; }
  function pick(test) { var out = []; F.forEach(function (s) { s.readings.forEach(function (r) { if (test(r)) out.push({ r: r, s: s }); }); }); return out; }
  function tone(c) { return /^up /.test(c) ? " up" : /^down /.test(c) ? " down" : ""; }
  /* full: the Sources tab, where the note under each figure says exactly which record it came from */
  function cell(o, src, full) {
    /* a price cell keeps every part in the page, so a new price can be written into it without redrawing the view */
    var live = Boolean(o.s.tier && o.r.key);
    return '<div class="lv-c' + (o.r.closed ? " lv-shut" : "") + '"' + (live ? ' data-rk="' + esc(o.r.key) + '"' : "") + (o.r.note && !full ? ' title="' + esc(o.r.note) + '"' : "") + '><span class="lv-l">' + esc(o.r.label) + "</span>" + (live ? '<span class="lv-cl"' + (o.r.closed ? "" : " hidden") + ">Market closed</span>" : "") + "<b>" + esc(o.r.text) + '</b>' + (o.r.change || live ? '<span class="lv-d' + tone(o.r.change || "") + '"' + (o.r.change ? "" : " hidden") + ">" + esc(o.r.change || "") + "</span>" : "") +
      '<span class="lv-p"><span class="lv-pt">' + esc(o.r.period) + "</span>" + (src ? " · " + esc(o.s.name) : "") + "</span>" + (full && X.spark && o.r.key ? X.spark(o.r.key) : "") + (full && o.r.note ? '<span class="lv-n">' + esc(o.r.note) + "</span>" : "") + "</div>";
  }
  /* some sources ask for a notice wherever their figures are shown */
  function notice(s) { return (s.caveat ? '<p class="lv-notice">' + esc(s.caveat) + (s.more ? ' <a href="' + esc(s.more[0]) + '" target="_blank" rel="noopener">' + esc(s.more[1]) + "</a>" : "") + "</p>" : "") + (!s.notice ? "" : '<p class="lv-notice">' + esc(s.notice) + (s.terms ? ' <a href="' + esc(s.terms) + '" target="_blank" rel="noopener">Read the terms</a>' : "") + "</p>"); }
  function notices(rows) { var seen = {}, h = ""; rows.forEach(function (o) { if (!seen[o.s.id]) { seen[o.s.id] = 1; h += notice(o.s); } }); return h; }
  function tag() { return sample ? '<span class="lv-tag sample">Sample values</span>' : '<span class="lv-tag">Live</span>'; }
  /* a source header says when it last answered, or for prices which board this account is on */
  function when(s) { return s.tier === "live" ? '<span class="lv-tag rt">Live prices</span>' : s.tier === "delayed" ? '<span class="lv-tag dl">Delayed prices</span>' : '<span class="lv-when">' + (sample ? "sample" : "updated " + ago(s.at)) + "</span>"; }
  function block(title, rows, src) { return rows.length ? '<h3 class="kick lv-h">' + title + tag() + '</h3><div class="lv-grid">' + rows.map(function (o) { return cell(o, src); }).join("") + "</div>" + notices(rows) : ""; }

  /* a desk: its readings sit above the briefing */
  X.deskLive = function (desk, body) {
    var rows = pick(function (r) { return r.desk === desk; }); if (!rows.length || !body) return;
    var el = document.createElement("section"); el.className = "blk lv"; el.innerHTML = block("Live readings", rows, true); body.appendChild(el);
  };
  /* Desks with no written read yet. Their live figures are the desk: one block per source, with what each is for.
     A desk appears as a tab the moment any source has a figure for it. */
  var DESKS = {
    macro: ["Index futures and macro", "#B9A6FF", "The stock index futures (/ES, /NQ) and the 10-year note (/ZN), next to the rates, jobs and prices reports that move them, read straight from the agencies that publish them.", { nyfed: "The rate banks pay each other overnight, and what the Fed is steering toward.", treasury: "What the government pays to borrow, from three months to thirty years.", bls: "The monthly jobs and prices reports that move rate expectations.", korvus: "The futures tape: stock indexes, the 10-year note and the euro.", bis: "Where each major central bank has set its rate, and the day it last moved.", fred: "The dollar against a broad basket, and the size of the Federal Reserve's balance sheet.", ofac: "Names the US Treasury has added to its sanctions list.", fred: "The dollar against a broad basket of currencies, from the St. Louis Fed.", worldbank: "The world economy as a whole, by year. Each country's own figures are on its panel on the map." }, [["Stock index futures", ["/ES", "/NQ", "/YM", "/RTY"]], ["Rates", ["/ZN", "/ZB", "/ZT"]]]],
    metals: ["Metals", "#C9D3E6", "Gold, silver and copper: the futures price, and where funds stand in each.", { korvus: "The futures price of each metal.", cftc: "Whether funds are betting on a rise or a fall, from the weekly positions report." }],
    health: ["Health", "#7FE0D2", "Drug and device decisions from the Food and Drug Administration: what was approved, and what was recalled.", { fda: "New approvals and the most serious recalls of the last 45 days. A company's name is tied to its ticker only for the large names Karasu can match with certainty." }],
    crops: ["Crops", "#A7D36B", "Corn, soybeans and wheat: the futures price, and where funds stand in each.", { korvus: "The futures price of each crop, in cents a bushel.", cftc: "Whether funds are betting on a rise or a fall, from the weekly positions report." }]
  };
  X.extraDesks = function () { return Object.keys(DESKS).filter(function (k) { return pick(function (r) { return r.desk === k; }).length; }).map(function (k) { return { k: k, title: DESKS[k][0], color: DESKS[k][1] }; }); };
  X.deskOther = function (k) {
    var D = DESKS[k]; if (!D) return "";
    var src = F.filter(function (s) { return s.readings.some(function (r) { return r.desk === k; }); });
    var read = X.crownBlock ? X.crownBlock(k) : "";
    /* the futures tied to the desk: only the ones with a live figure get a button, so none leads to an empty page */
    var ties = (D[4] || []).map(function (g) { var on = g[1].filter(function (sym) { return pick(function (r) { return r.sym === sym; }).length; }); return on.length ? '<div class="dk-tie"><span class="kick">' + esc(g[0]) + '</span><div class="chips">' + on.map(function (sym) { return '<button type="button" class="chip" data-sym="' + esc(sym) + '">' + esc(sym) + "</button>"; }).join("") + "</div></div>" : ""; }).join("");
    return '<section class="blk lv dk-intro"><h3 class="kick lv-h">' + D[0] + tag() + '</h3><p class="lede">' + D[2] + (read ? "" : " This desk shows figures only. It has no written read yet, so nothing here says what the numbers mean for a stock.") + "</p>" + ties + "</section>" + read +
      src.map(function (s) { var rows = s.readings.filter(function (r) { return r.desk === k; }); return '<section class="blk lv"><h3 class="kick lv-h">' + esc(s.name) + when(s) + "</h3>" + (D[3][s.id] ? '<p class="lv-about">' + D[3][s.id] + "</p>" : "") + '<div class="lv-grid">' + rows.map(function (r) { return cell({ r: r, s: s }, false, true); }).join("") + "</div>" + notice(s) + "</section>"; }).join("");
  };
  /* a ticker or a future: the readings tied to it */
  X.tickerLive = function (sym) {
    var rows = pick(function (r) { return r.sym === sym; });
    return rows.length ? '<div class="blk lv lv-tk">' + block("Live readings", rows, true) + "</div>" : "";
  };
  /* the Sources tab: every connected source and when it last answered */
  var sv = X.srcView;
  if (sv) X.srcView = function () {
    if (!sample && Date.now() - asked > 60000) load(); /* opening the tab asks again, so a feed that just connected shows without a reload */
    if (!F.length) return sv();
    return '<div class="lv-all"><span class="kick">Connected now' + tag() + '</span><h2 style="margin-top:6px">' + F.length + (F.length === 1 ? " source is" : " sources are") + ' feeding the terminal</h2><p class="lede">Each figure is the latest the source has published. The terminal asks again on a timer and keeps the last good answer if a source is down.</p>' +
      F.map(function (s) { return '<section class="blk lv"><h3 class="kick lv-h">' + esc(s.name) + when(s) + '</h3><div class="lv-grid">' + s.readings.map(function (r) { return cell({ r: r, s: s }, false, true); }).join("") + "</div>" + notice(s) + "</section>"; }).join("") + '</div><div class="src-rest">' + sv() + "</div>";
  };
  function redraw() { if (state.view === "desks" || state.view === "sources" || state.view === "tickers") X.show(state.view); }
  /* ---- prices: the one source that changes every few seconds ---- */
  function board(list) { for (var i = 0; i < list.length; i++) if (list[i].tier) return i; return -1; }
  function shape(s) { return s ? s.id + "|" + s.tier + "|" + s.readings.map(function (r) { return r.key; }).join(",") : ""; }
  function rest(list) { return JSON.stringify(list.filter(function (s) { return !s.tier; })); }
  function flash(b, dir) { b.classList.remove("tk-up", "tk-down"); b.classList.add(dir); clearTimeout(b._tk); b._tk = setTimeout(function () { b.classList.remove(dir); }, 700); }
  /* writes a newer board into the cells already on the page */
  function patch(was, s) {
    if (!s) return; var old = {}; if (was) was.readings.forEach(function (r) { old[r.key] = r; });
    s.readings.forEach(function (r) {
      var o = old[r.key], dir = o && typeof o.value === "number" && typeof r.value === "number" ? (r.value > o.value ? "tk-up" : r.value < o.value ? "tk-down" : "") : "";
      Array.prototype.forEach.call(document.querySelectorAll('.lv-c[data-rk="' + r.key + '"]'), function (n) {
        var b = n.querySelector("b"), d = n.querySelector(".lv-d"), p = n.querySelector(".lv-pt"), nt = n.querySelector(".lv-n"), cl = n.querySelector(".lv-cl");
        n.classList.toggle("lv-shut", Boolean(r.closed)); if (cl) cl.hidden = !r.closed;
        if (b && b.textContent !== r.text) { b.textContent = r.text; if (dir) flash(b, dir); }
        if (d) { d.textContent = r.change || ""; d.className = "lv-d" + tone(r.change || ""); d.hidden = !r.change; }
        if (p) p.textContent = r.period;
        if (nt) nt.textContent = r.note || ""; else if (r.note) n.title = r.note;
      });
    });
  }
  var timer = 0, ticking = false;
  function wait(sec) { clearTimeout(timer); timer = setTimeout(prices, sec * 1000); }
  function prices() {
    if (sample) return;
    if (document.hidden) return wait(5); /* a tab nobody is looking at does not ask */
    fetch("/api/prices").then(function (r) { if (!r.ok) throw new Error("none"); return r.json(); }).then(function (j) {
      var s = j.source, i = board(F), was = i >= 0 ? F[i] : null;
      if (!s) { if (was) { F.splice(i, 1); redraw(); } }
      else if (!was) load(); /* the board just came up: take the whole list so it lands in its place */
      else { F[i] = s; if (shape(s) === shape(was)) patch(was, s); else redraw(); ticked(); }
      wait(Math.max(2, Number(j.every) || 60));
    }).catch(function () { wait(30); });
  }
  document.addEventListener("visibilitychange", function () { if (!document.hidden && ticking) prices(); });

  var asked = 0;
  function load() {
    asked = Date.now();
    fetch("/api/feeds").then(function (r) { if (!r.ok) throw new Error("none"); return r.json(); }).then(function (j) {
      var next = j.sources || [], i = board(F), was = i >= 0 ? F[i] : null, n = board(next), now = n >= 0 ? next[n] : null;
      /* prices move all day, so they alone never count as a reason to redraw a view someone is reading */
      var same = rest(next) === rest(F) && shape(now) === shape(was);
      F = next; sample = false; X.extras = j.extras || []; told(); if (same) patch(was, now); else redraw();
      if (!ticking) { ticking = true; prices(); }
    }).catch(function () { if (!window.KARASU_PLAN && !F.length) { F = SAMPLE; sample = true; told(); redraw(); } });
  }
  /* other parts of the terminal that build on the figures are told when a new list arrives, and when a price moves */
  function told() { (X.onFeeds || []).forEach(function (fn) { try { fn(F, sample); } catch (e) { /* one listener failing does not stop the figures */ } }); }
  function ticked() { (X.onPrices || []).forEach(function (fn) { try { fn(); } catch (e) { /* as above */ } }); }
  X.feeds = function () { return F; };
  load(); setInterval(function () { if (!document.hidden && !sample) load(); }, 10 * 60000);
})();
