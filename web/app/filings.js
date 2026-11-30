/* Karasu filings: what a company has told the SEC, on its ticker page.
   Material events in plain words, the latest reports, and what insiders bought and sold, each linked to the filing.
   Public record, so both plans see it. The server asks the SEC when a ticker page opens and keeps the answer half an hour.
   With no server behind the page (the preview) the block says so instead of showing made-up filings. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.state) return;
  var esc = X.esc, kept = {}, more0 = X.tickerMore, HEAD = '<h3 class="kick">Filed with the SEC</h3>';
  X.tickerMore = function (sym) {
    var h = more0 ? more0(sym) : "";
    return /^[A-Z0-9][A-Z0-9.\-]*$/.test(sym) ? h + '<div class="blk fil" data-fil="' + esc(sym) + '">' + HEAD + '<p class="note">Asking the SEC for this company\'s filings.</p></div>' : h; /* a futures contract files nothing */
  };
  function link(url, text) { return url ? '<a href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(text) + "</a>" : esc(text); }
  function table(title, rows) { return rows.length ? '<h4 class="fil-h">' + title + '</h4><div class="scroller"><table class="tbl fil-t"><tbody>' + rows.join("") + "</tbody></table></div>" : ""; }
  function paint(el, j, status) {
    if (!el.isConnected) return;
    if (!j || !j.ok) {
      var why = !j ? (window.KARASU_PLAN ? "The filings did not load. Try again in a minute." : "Filings load on the live site, straight from the SEC.") : status === 404 ? "The SEC has no filer under this ticker. A company listed only outside the US does not file there." : j.error || "The filings did not load.";
      el.innerHTML = HEAD + '<p class="note">' + esc(why) + "</p>"; return;
    }
    var ev = j.events.map(function (e) { return '<tr><td class="mn">' + esc(e.when) + "</td><td>" + e.what.map(esc).join(" · ") + (e.results ? ' <span class="fil-tag">Results</span>' : "") + '</td><td class="r mn">' + link(e.url, e.form) + "</td></tr>"; });
    var rp = j.reports.map(function (r) { return '<tr><td class="mn">' + esc(r.when) + "</td><td>" + esc(r.kind) + (r.period ? " for the period to " + esc(r.period) : "") + '</td><td class="r mn">' + link(r.url, r.form) + "</td></tr>"; });
    var ins = j.insiders.map(function (i) {
      var tone = i.market ? (i.text.indexOf("bought") === 0 ? " fil-buy" : i.text.indexOf("sold") === 0 ? " fil-sell" : "") : "";
      return '<tr><td class="mn">' + esc(i.when) + "</td><td>" + (i.owner ? "<b>" + esc(i.owner) + "</b>" + (i.role ? ", " + esc(i.role) : "") + '<span class="fil-x' + tone + '">' + esc(i.text) + "</span>" : '<span class="fil-x">The detail of this filing could not be read. The filing itself is linked.</span>') + '</td><td class="r mn">' + link(i.url, "Form 4") + "</td></tr>";
    });
    var body = table("What it has reported, past year", ev) + table("Latest reports", rp) + table("Insider filings, past 120 days" + (j.insidersIn120Days > ins.length ? " · newest " + ins.length + " of " + j.insidersIn120Days : ""), ins);
    el.innerHTML = HEAD + (body || '<p class="note">No material events, reports or insider filings in the past year.</p>') +
      '<p class="note fil-src">Source: SEC EDGAR, as filed by ' + esc(String(j.name).replace(/\.$/, "")) + ". Bought and sold are open market trades. Awards, option exercises and tax withholding are pay, not a view on the price. " + link(j.page, "All filings on sec.gov") + "</p>";
  }
  function fill(el) {
    if (el.dataset.asked) return; el.dataset.asked = "1";
    var sym = el.getAttribute("data-fil"), k = kept[sym]; if (k && Date.now() - k.at < 6e5) return paint(el, k.j, 200);
    fetch("/api/filings/" + encodeURIComponent(sym)).then(function (r) { return r.json().then(function (j) { return { status: r.status, j: j }; }); })
      .then(function (x) { if (x.j && x.j.ok) kept[sym] = { at: Date.now(), j: x.j }; paint(el, x.j, x.status); }).catch(function () { paint(el, null, 0); });
  }
  /* the ticker page is redrawn as a whole, so the block is filled whenever a fresh one appears */
  function scan() { Array.prototype.forEach.call(document.querySelectorAll("[data-fil]"), fill); }
  var host = document.getElementById("tk-detail"); if (host) new MutationObserver(scan).observe(host, { childList: true });
  scan();
})();
