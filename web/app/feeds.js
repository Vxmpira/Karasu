/* Karasu live readings: the latest figure from every connected source, shown on its desk, on the ticker it
   belongs to, and together on the Sources tab. Facts with a date and a source, so both plans see them.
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
      { label: "US unemployment rate", text: "4.4%", change: "up 0.1 points on the month", period: "Sample month", desk: "macro" }] }];
  function ago(ms) { var m = Math.max(0, (Date.now() - ms) / 60000); return m < 2 ? "just now" : m < 90 ? Math.round(m) + " minutes ago" : m < 2880 ? Math.round(m / 60) + " hours ago" : Math.round(m / 1440) + " days ago"; }
  function pick(test) { var out = []; F.forEach(function (s) { s.readings.forEach(function (r) { if (test(r)) out.push({ r: r, s: s }); }); }); return out; }
  function tone(c) { return /^up /.test(c) ? " up" : /^down /.test(c) ? " down" : ""; }
  /* full: the Sources tab, where the note under each figure says exactly which record it came from */
  function cell(o, src, full) {
    return '<div class="lv-c"' + (o.r.note && !full ? ' title="' + esc(o.r.note) + '"' : "") + '><span class="lv-l">' + esc(o.r.label) + '</span><b>' + esc(o.r.text) + '</b>' + (o.r.change ? '<span class="lv-d' + tone(o.r.change) + '">' + esc(o.r.change) + "</span>" : "") +
      '<span class="lv-p">' + esc(o.r.period) + (src ? " · " + esc(o.s.name) : "") + "</span>" + (full && o.r.note ? '<span class="lv-n">' + esc(o.r.note) + "</span>" : "") + "</div>";
  }
  /* some sources ask for a notice wherever their figures are shown */
  function notice(s) { return (s.ownerOnly ? '<p class="lv-notice">Only owner accounts see this feed. Other accounts do not get these prices.</p>' : "") + (s.caveat ? '<p class="lv-notice">' + esc(s.caveat) + (s.more ? ' <a href="' + esc(s.more[0]) + '" target="_blank" rel="noopener">' + esc(s.more[1]) + "</a>" : "") + "</p>" : "") + (!s.notice ? "" : '<p class="lv-notice">' + esc(s.notice) + (s.terms ? ' <a href="' + esc(s.terms) + '" target="_blank" rel="noopener">Read the terms</a>' : "") + "</p>"); }
  function notices(rows) { var seen = {}, h = ""; rows.forEach(function (o) { if (!seen[o.s.id]) { seen[o.s.id] = 1; h += notice(o.s); } }); return h; }
  function tag() { return sample ? '<span class="lv-tag sample">Sample values</span>' : '<span class="lv-tag">Live</span>'; }
  function block(title, rows, src) { return rows.length ? '<h3 class="kick lv-h">' + title + tag() + '</h3><div class="lv-grid">' + rows.map(function (o) { return cell(o, src); }).join("") + "</div>" + notices(rows) : ""; }

  /* a desk: its readings sit above the briefing */
  X.deskLive = function (desk, body) {
    var rows = pick(function (r) { return r.desk === desk; }); if (!rows.length || !body) return;
    var el = document.createElement("section"); el.className = "blk lv"; el.innerHTML = block("Live readings", rows, true); body.appendChild(el);
  };
  /* Macro has no written desk yet, so its live readings are the desk: one block per source, with what each is for */
  var MACRO = { nyfed: "The rate banks pay each other overnight, and what the Fed is steering toward.", treasury: "What the government pays to borrow, from three months to thirty years.", bls: "The monthly jobs and prices reports that move rate expectations.", korvus: "The futures tape: stock indexes, gold, the 10-year note and the euro.", fred: "The dollar against a broad basket of currencies, from the St. Louis Fed." };
  X.extraDesks = function () { return pick(function (r) { return r.desk === "macro"; }).length ? [{ k: "macro", title: "Macro", color: "#B9A6FF" }] : []; };
  X.deskOther = function (k) {
    var src = F.filter(function (s) { return s.readings.some(function (r) { return r.desk === k; }); });
    return '<section class="blk lv dk-intro"><h3 class="kick lv-h">Macro' + tag() + '</h3><p class="lede">Rates, jobs and prices, read straight from the agencies that publish them. This desk shows figures only. It has no written read yet, so nothing here says what the numbers mean for a stock.</p></section>' +
      src.map(function (s) { var rows = s.readings.filter(function (r) { return r.desk === k; }); return '<section class="blk lv"><h3 class="kick lv-h">' + esc(s.name) + '<span class="lv-when">' + (sample ? "sample" : "updated " + ago(s.at)) + "</span></h3>" + (MACRO[s.id] ? '<p class="lv-about">' + MACRO[s.id] + "</p>" : "") + '<div class="lv-grid">' + rows.map(function (r) { return cell({ r: r, s: s }, false, true); }).join("") + "</div>" + notice(s) + "</section>"; }).join("");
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
      F.map(function (s) { return '<section class="blk lv"><h3 class="kick lv-h">' + esc(s.name) + '<span class="lv-when">' + (sample ? "sample" : "updated " + ago(s.at)) + '</span></h3><div class="lv-grid">' + s.readings.map(function (r) { return cell({ r: r, s: s }, false, true); }).join("") + "</div>" + notice(s) + "</section>"; }).join("") + '</div><div class="src-rest">' + sv() + "</div>";
  };
  function redraw() { if (state.view === "desks" || state.view === "sources" || state.view === "tickers") X.show(state.view); }
  var asked = 0;
  function load() {
    asked = Date.now();
    fetch("/api/feeds").then(function (r) { if (!r.ok) throw new Error("none"); return r.json(); }).then(function (j) { var next = j.sources || [], same = JSON.stringify(next) === JSON.stringify(F); F = next; sample = false; if (!same) redraw(); })
      .catch(function () { if (!window.KARASU_PLAN && !F.length) { F = SAMPLE; sample = true; redraw(); } });
  }
  X.feeds = function () { return F; };
  load(); setInterval(function () { if (!document.hidden && !sample) load(); }, 10 * 60000);
})();
