// The parts of Karasu anyone can see without an account: the map preview's data and a page for every listed company.
// Only facts go out here: what was seen, its source and its date. The read, the checks and whether a ticker is helped or hurt stay
// behind the paid plan, the same line the free plan draws. Plain functions with no library, so each one is tested on its own.

const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const KINDS = ["Tanker", "Cargo", "Passenger", "Fishing", "Tug", "Other"];

/** The data points for the public map: facts only, as on the free plan. */
export function publicPoints(K) {
  return {
    layers: K.layers,
    points: K.points.filter((p) => p.hot && p.ll).map((p) => ({ id: p.id, name: p.name, lab: p.lab || p.name, layer: p.layer, ll: p.ll, when: p.when || "", what: p.what || "", src: p.src || "", ...(p.detail ? { detail: p.detail } : {}), ties: (p.tied || []).length }))
  };
}

/**
 * Ships for the public map: a thinned picture, positions rounded to about a kilometre, no names and no ids.
 * Enough to see the world's traffic. Opening a ship, its name, speed and destination are for accounts.
 */
export function publicShips(ships, { limit = 2500, now = Date.now() } = {}) {
  const list = [...ships].filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
  const step = Math.max(1, Math.ceil(list.length / limit)), r = (v) => Math.round(v * 100) / 100;
  const out = [];
  for (let i = 0; i < list.length && out.length < limit; i += step) { const s = list[i]; out.push([r(s.lon), r(s.lat), Math.max(0, KINDS.indexOf(s.type)), (s.sog || 0) >= 1 ? 1 : 0]); }
  return { kinds: KINDS, total: list.length, shown: out.length, ships: out, at: now };
}

// ---------- company pages ----------
/** The company list as objects, from the {fields, rows} file the SEC collector writes. */
export function companyIndex(json) {
  const f = json.fields || ["s", "n", "x", "c", "sec", "ind", "cap", "st", "city", "sp"], at = (k) => f.indexOf(k);
  const by = new Map();
  for (const row of json.rows || []) {
    const c = { sym: row[at("s")], name: row[at("n")], exch: row[at("x")], country: row[at("c")], sector: row[at("sec")], industry: row[at("ind")], cap: row[at("cap")], state: row[at("st")], city: row[at("city")], sp: row[at("sp")] };
    if (c.sym && /^[A-Z0-9.\-]{1,12}$/.test(c.sym)) by.set(c.sym, c);
  }
  return by;
}
/** Market value from the list's millions: 4978144 reads as $4.98T. */
export function capLabel(m) {
  if (!Number.isFinite(m) || m <= 0) return "";
  if (m >= 1e6) return `$${(m / 1e6).toFixed(2)}T`;
  if (m >= 1e3) return `$${(m / 1e3).toFixed(m >= 1e5 ? 0 : 1)}B`;
  return `$${Math.round(m)}M`;
}
/** The data points tied to a ticker, for its public page. Whether each helps or hurts is the paid read, so it is not here. */
export const pointsFor = (K, sym) => K.points.filter((p) => p.hot && (p.tied || []).some((t) => t[0] === sym));

/** The body of one company's public page. `K` is the full terminal data; only facts from it are written into the page. */
export function companyBody(c, K, { peers = [] } = {}) {
  const t = K.tickers[c.sym] || {}, pts = pointsFor(K, c.sym);
  const where = [c.city, c.state || (c.country && c.country !== "United States" ? c.country : "")].filter(Boolean).join(", ");
  const facts = [["Ticker", c.sym], ["Exchange", c.exch], ["Sector", c.sector], ["Industry", c.industry], ["Based in", where], ["Market value", capLabel(c.cap)], ["In the S&amp;P 500", c.sp ? "Yes" : ""]].filter((x) => x[1]);
  const kpis = Array.isArray(t.kpis) && t.kpis.length ? `<section class="sec"><h2>Latest results</h2>${t.asof ? `<p class="fine">${esc(t.asof)}</p>` : ""}<dl class="kv">${t.kpis.map((k) => `<dt>${esc(k[0])}</dt><dd><b>${esc(k[1])}</b>${k[2] ? ` <span style="color:var(--mute)">${esc(k[2])}</span>` : ""}</dd>`).join("")}</dl>${t.note ? `<p style="margin-top:12px;color:var(--mute)">${esc(t.note)}</p>` : ""}</section>` : "";
  const list = pts.length
    ? `<ul class="cp-points">${pts.map((p) => `<li><p class="meta"><time>${esc(p.when)}</time> · ${esc((K.layers[p.layer] || [p.layer])[0])}</p><h3>${esc(p.name)}</h3><p>${esc(p.what)}</p><p class="fine">${esc(p.src)}</p><p class="lockline">How it touches ${esc(c.sym)}, what it likely means and how to check it are in the full read. <a href="/signup?next=${encodeURIComponent("/map/" + p.id)}">Open it free</a></p></li>`).join("")}</ul>`
    : `<p style="color:var(--mute)">No data point on the map is tied to ${esc(c.name)} yet. Its filings, insider trades and contract awards are in the terminal.</p>`;
  const peerLinks = peers.length ? `<section class="sec"><h2>Others in ${esc(c.industry || c.sector)}</h2><p class="cp-peers">${peers.map((p) => `<a href="/company/${encodeURIComponent(p.sym)}">${esc(p.sym)} <span>${esc(p.name)}</span></a>`).join("")}</p></section>` : "";
  const ld = { "@context": "https://schema.org", "@type": "Corporation", name: c.name, tickerSymbol: c.sym, ...(where ? { address: where } : {}) };
  return `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
<div class="legal cp"><div class="wrap">
  <p class="kick"><a href="/companies">Companies</a> · ${esc(c.sector || "Listed company")}</p>
  <h1 style="margin-top:14px">${esc(c.name)} <span class="cp-sym">${esc(c.sym)}</span></h1>
  <p class="lede" style="margin-top:12px">${pts.length ? `${pts.length} data point${pts.length === 1 ? "" : "s"} on the Karasu map ${pts.length === 1 ? "is" : "are"} tied to ${esc(c.name)}: what was seen, its source and its date.` : `${esc(c.name)} on Karasu: the facts, and the real-world events tied to it as they reach the map.`}</p>
  <div class="cta" style="margin-top:22px"><a class="btn pri" href="/tickers/${encodeURIComponent(c.sym)}">Open ${esc(c.sym)} in the terminal <span class="arr" aria-hidden="true">&rarr;</span></a><a class="btn" href="/see">See the map</a></div>
  <section class="sec"><h2>The company</h2><dl class="kv">${facts.map((f) => `<dt>${f[0]}</dt><dd>${esc(f[1])}</dd>`).join("")}</dl></section>
  ${kpis}
  <section class="sec"><h2>On the map</h2>${list}</section>
  ${peerLinks}
  <p class="fine" style="margin-top:32px">Facts from public sources, each with its source and date. Karasu is a research tool and not investment advice.</p>
</div></div>`;
}
export const companyTitle = (c) => `${c.name} (${c.sym}): data points, results and contract awards · Karasu`;
export const companyDesc = (c, K) => { const n = pointsFor(K, c.sym).length; return `${c.name} (${c.sym})${c.industry ? `, ${c.industry}` : ""}. ${n ? `${n} real-world data point${n === 1 ? "" : "s"} tied to it, each with its source and date.` : "The facts, filings and the real-world events tied to it."} Free on Karasu.`; };

/** A few companies in the same industry, largest first, for links between pages. */
export function peersOf(c, all, n = 8) {
  return [...all.values()].filter((x) => x.sym !== c.sym && x.industry && x.industry === c.industry).sort((a, b) => (b.cap || 0) - (a.cap || 0)).slice(0, n);
}

/** The company directory: the largest names on the first page, then one page per first letter. */
export function directoryBody(all, letter = "") {
  const list = [...all.values()], letters = [...new Set(list.map((c) => /[A-Z]/.test(c.sym[0]) ? c.sym[0] : "#"))].sort();
  const pick = letter ? list.filter((c) => (letter === "#" ? !/[A-Z]/.test(c.sym[0]) : c.sym[0] === letter)).sort((a, b) => a.sym.localeCompare(b.sym)) : list.sort((a, b) => (b.cap || 0) - (a.cap || 0)).slice(0, 120);
  const nav = letters.map((l) => `<a href="/companies/${l === "#" ? "0-9" : l.toLowerCase()}"${l === letter ? ' aria-current="page"' : ""}>${l}</a>`).join("");
  return `<div class="legal cp"><div class="wrap">
  <p class="kick">Companies</p><h1 style="margin-top:14px">${letter ? `Companies starting with ${esc(letter)}` : "Every listed company, with a page of its own."}</h1>
  <p class="lede" style="margin-top:12px">${all.size.toLocaleString("en-US")} US-listed companies. Each page shows the facts and the data points on the map tied to it.</p>
  <p class="cp-letters">${nav}</p>
  <ul class="cp-dir">${pick.map((c) => `<li><a href="/company/${encodeURIComponent(c.sym)}"><b>${esc(c.sym)}</b> ${esc(c.name)}</a><span>${esc(c.industry || c.sector || "")}</span></li>`).join("")}</ul>
</div></div>`;
}
export const letterOf = (seg) => (seg === "0-9" ? "#" : /^[a-z]$/.test(seg) ? seg.toUpperCase() : null);
