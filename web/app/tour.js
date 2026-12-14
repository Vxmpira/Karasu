/* A short first-visit guide in the terminal. Shown once, after sign-up (the page opens with ?tour=1), or from the Help menu
   by calling window.KarasuTour(). Three steps, each one sentence or two, and it never blocks the map. */
(function (window, document) {
  "use strict";
  var free = window.KARASU_PLAN === "free";
  var STEPS = [
    ["Start with a data point", "Each dot on the map is something that happened in the real world: a port count, a cattle report, a contract award. Click one to see what was seen, its source and its date."],
    ["Then read what it means", free ? "The read says what the data point likely means for prices, how to check it yourself and which tickers it touches. You can open 3 full reads a week on the free plan." : "The read says what the data point likely means for prices, how to check it yourself and which tickers it touches."],
    ["Keep what you care about", "Press Watch on a ticker, ship or data point. Your watchlist is on your account page" + (free ? "." : ", and you can get an email when something on it moves.")]
  ];
  function show() {
    if (document.getElementById("ktour")) return;
    var i = 0, box = document.createElement("aside");
    box.id = "ktour"; box.setAttribute("role", "dialog"); box.setAttribute("aria-label", "Getting started");
    box.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:9999;width:min(340px,calc(100vw - 32px));background:rgba(9,8,12,.97);border:1px solid rgba(232,199,127,.4);border-radius:10px;padding:16px 16px 14px;color:#ECEAF4;font:14.5px/1.5 Inter,system-ui,sans-serif;box-shadow:0 20px 50px -20px #000";
    function paint() {
      var s = STEPS[i], last = i === STEPS.length - 1;
      box.innerHTML = '<div style="font:500 11px JetBrains Mono,monospace;letter-spacing:.06em;text-transform:uppercase;color:#E8C77F">Getting started · ' + (i + 1) + " of " + STEPS.length + '</div><h3 style="margin:6px 0 6px;font-size:17px">' + s[0] + '</h3><p style="margin:0 0 12px;color:#C9C6D3">' + s[1] + '</p><div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" data-t="skip" style="background:none;border:0;color:#A3A0B4;cursor:pointer;font:inherit">' + (last ? "Close" : "Skip") + '</button>' + (last ? "" : '<button type="button" data-t="next" style="background:#FF3FA4;color:#07050a;border:0;border-radius:6px;padding:7px 14px;font:600 14px Inter,system-ui,sans-serif;cursor:pointer">Next</button>') + "</div>";
    }
    function done() { try { localStorage.setItem("karasu-tour", "done"); } catch (e) {} box.remove(); document.removeEventListener("keydown", key); }
    function key(e) { if (e.key === "Escape") done(); }
    box.addEventListener("click", function (e) { var b = e.target.closest("[data-t]"); if (!b) return; if (b.dataset.t === "next") { i++; paint(); } else done(); });
    document.addEventListener("keydown", key);
    paint(); document.body.appendChild(box);
  }
  window.KarasuTour = show;
  var asked = /[?&]tour=1\b/.test(location.search), seen = false;
  try { seen = localStorage.getItem("karasu-tour") === "done"; } catch (e) {}
  if (asked) { try { history.replaceState(history.state, "", location.pathname + location.search.replace(/([?&])tour=1(&|$)/, function (m, a, b) { return b ? a : ""; }).replace(/\?$/, "") + location.hash); } catch (e) {} }
  if (asked && !seen) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(show, 1200); }); else setTimeout(show, 1200); }
})(window, document);
