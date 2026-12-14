/* Karasu stock prices: the latest price on a company's page, and beside each ticker tied to a map point.
   From FMP through the server, which keeps each price a minute while the market is open. Futures keep their own live
   board from Korvus, so a symbol with a leading slash is left alone here.
   With no server behind the page (the preview), or before PRICES_API_KEY is set, nothing is shown: no made-up prices. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.state) return;
  var esc = X.esc, SYM = /^[A-Z][A-Z0-9]{0,6}([.\-][A-Z0-9]{1,3})?$/, Q = {}, off = false, every = 60, timer = 0, busy = false, HEAD = '<h3 class="kick">Price</h3>';
  var css = document.createElement("style");
  css.textContent = ".px-row{display:flex;align-items:baseline;gap:12px;flex-wrap:wrap}.px-row b{font:500 26px var(--mono)}.px-d{font:500 13px var(--mono);color:var(--mute)}.px-d.up,.tie-px .up{color:var(--green,#5BD69A)}.px-d.down,.tie-px .down{color:var(--down,#FF6B7A)}" +
    ".px-meta{display:flex;gap:16px;flex-wrap:wrap;margin-top:6px;font-size:12.5px;color:var(--mute)}.px-meta b{color:var(--bone);font-weight:500}.tie-px{display:block;font:500 12px var(--mono);color:var(--bone);margin-bottom:2px}";
  document.head.appendChild(css);

  var live0 = X.tickerLive;
  X.tickerLive = function (sym) {
    var h = live0 ? live0(sym) : "";
    return SYM.test(sym) && !off ? '<div class="blk px" data-px="' + esc(sym) + '" hidden>' + HEAD + "</div>" + h : h;
  };

  function money(n) { return n == null ? "" : "$" + n.toLocaleString("en-US", { minimumFractionDigits: n < 1 ? 4 : 2, maximumFractionDigits: n < 1 ? 4 : 2 }); }
  function sign(n, dp) { return (n > 0 ? "+" : n < 0 ? "\u2212" : "") + Math.abs(n).toFixed(dp); }
  function dir(q) { return q.change > 0 ? " up" : q.change < 0 ? " down" : ""; }
  function move(q) { return q.change == null ? "" : sign(q.change, 2) + (q.pct == null ? "" : " (" + sign(q.pct, 2) + "%)"); }
  function when(ms) {
    if (!ms) return "";
    var d = new Date(ms), o = { timeZone: "America/New_York" };
    return d.toLocaleString("en-US", Object.assign({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }, o)) + " ET";
  }
  function big(el, q) {
    el.hidden = false;
    if (!q) { el.innerHTML = HEAD + '<p class="note">No price for this ticker from the source. It may trade only outside the US.</p>'; return; }
    var meta = [];
    if (q.prev != null) meta.push("Previous close <b>" + money(q.prev) + "</b>");
    if (q.low != null && q.high != null) meta.push("Day range <b>" + money(q.low) + " to " + money(q.high) + "</b>");
    if (q.volume != null) meta.push("Volume <b>" + q.volume.toLocaleString("en-US") + "</b>");
    el.innerHTML = HEAD + '<div class="px-row"><b class="num">' + money(q.price) + '</b><span class="px-d' + dir(q) + '">' + move(q) + "</span></div>" +
      (meta.length ? '<div class="px-meta"><span>' + meta.join("</span><span>") + "</span></div>" : "") +
      '<p class="note">' + (q.at ? "Last trade " + when(q.at) + ". " : "") + "From Financial Modeling Prep. Not advice.</p>";
  }
  function small(el, q) {
    var host = el.querySelector(".why"); if (!host) return;
    var s = host.querySelector(".tie-px");
    if (!q) { if (s) s.remove(); return; }
    if (!s) { s = document.createElement("span"); s.className = "tie-px"; host.insertBefore(s, host.firstChild); }
    s.innerHTML = money(q.price) + ' <span class="' + dir(q).trim() + '">' + esc(q.pct == null ? "" : sign(q.pct, 2) + "%") + "</span>";
  }
  /* each spot remembers what it shows, so a repaint that changes nothing touches nothing (and does not wake the observer below) */
  function ver(q) { return q ? q.price + "|" + q.change + "|" + q.at : "none"; }
  function paint() {
    [["[data-px]", "data-px", big], [".tie[data-sym]", "data-sym", small]].forEach(function (k) {
      Array.prototype.forEach.call(document.querySelectorAll(k[0]), function (el) {
        var s = el.getAttribute(k[1]); if (!(s in Q)) return;
        var v = ver(Q[s]); if (el.getAttribute("data-pxv") === v) return;
        el.setAttribute("data-pxv", v); k[2](el, Q[s]);
      });
    });
  }
  function shown() {
    var out = {};
    Array.prototype.forEach.call(document.querySelectorAll("[data-px], .tie[data-sym]"), function (el) { var s = el.getAttribute("data-px") || el.getAttribute("data-sym"); if (SYM.test(s)) out[s] = 1; });
    return Object.keys(out).slice(0, 50);
  }
  /* missing only: the tickers on screen that have no answer yet. all: every ticker on screen, for the timed refresh */
  function load(all) {
    if (off || busy || !window.KARASU_PLAN) return; /* the preview has no server to ask */
    var want = shown().filter(function (s) { return all || !(s in Q); }); if (!want.length) return;
    busy = true;
    fetch("/api/stocks?symbols=" + encodeURIComponent(want.join(","))).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      busy = false; if (!j) return;
      if (j.off) { off = true; Array.prototype.forEach.call(document.querySelectorAll("[data-px]"), function (el) { el.remove(); }); return; }
      if (!j.ok) return;
      want.forEach(function (s) { if (j.quotes[s]) Q[s] = j.quotes[s]; else if (!j.error && !(s in Q)) Q[s] = null; }); /* a failed ask is not read as "no price" */
      every = Math.max(30, Number(j.every) || 60); paint();
      if (!j.error) load(false); /* tickers that appeared while this answer was on its way */
    }).catch(function () { busy = false; });
  }
  function tick() { clearTimeout(timer); timer = setTimeout(function () { if (!document.hidden) load(true); tick(); }, every * 1000); }

  /* pages are redrawn as a whole, so new price spots are found as they appear */
  var soon = 0;
  new MutationObserver(function () { clearTimeout(soon); soon = setTimeout(function () { paint(); load(false); }, 120); }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) load(true); });
  load(false); tick();
})();
