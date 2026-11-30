/* Karasu reader: the desk reads Crown wrote from the live figures and approved. The server sends them to paid
   accounts only, and tells a free account which desks have one. A read is shown exactly as Crown wrote it, with
   the time it was written and the figures it was written from. With no server behind it (the preview) nothing is shown. */
(function () {
  "use strict";
  var X = window.KX; if (!X || !X.state) return;
  var esc = X.esc, R = {}, have = [];
  X.crownFor = function (k) { return R[k] || null; };
  X.crownHas = function (k) { return have.indexOf(k) >= 0; };
  X.crownNote = function (r) {
    return '<p class="note crn">Written by Crown, BlackCrown\'s own model, on ' + esc(r.when) + ", from the " + r.figures.length + " figures below, and approved by Crown. No person reviewed it. It is research, not advice.</p>" +
      '<details class="crn-f"><summary>The figures it was written from</summary><ul>' + r.figures.map(function (f) {
        return "<li><b>" + esc(f.label) + "</b> " + esc(f.text) + (f.change ? ", " + esc(f.change) : "") + " <span>" + esc([f.period, f.source].filter(Boolean).join(" · ")) + "</span></li>";
      }).join("") + "</ul></details>";
  };
  /* a desk with no typed-in read of its own: the whole block, or the lock for a free account */
  X.crownBlock = function (k) {
    var r = R[k];
    if (r && X.paid()) return '<section class="blk crn-b"><h3 class="kick">The desk read</h3>' + X.readBox(r.label, r.tone, r.weight, r.horizon, r.text) + '<h3 class="kick" style="margin:16px 0 6px">How to check it</h3>' + X.checksHTML(r.checks) + X.crownNote(r) + "</section>";
    if (!X.paid() && X.crownHas(k)) return '<section class="blk crn-b"><h3 class="kick">The desk read</h3>' + X.lockHTML() + "</section>";
    return "";
  };
  function load() {
    if (!window.KARASU_PLAN) return;
    fetch("/api/reads", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j) return;
      var was = JSON.stringify([R, have]); R = j.desks || {}; have = j.have || [];
      if (JSON.stringify([R, have]) !== was && X.state.view === "desks") X.show("desks");
    }).catch(function () { /* the desks keep what they had */ });
  }
  load(); setInterval(load, 10 * 60 * 1000);
})();
