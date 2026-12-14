// Builds the public pages from site-src/ into web/, and a single-file preview into preview/site.html.
//   node scripts/build-site.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { newest, whenValue } from "../server/growth.mjs";
const root = path.dirname(path.dirname(fileURLToPath(import.meta.url))), src = path.join(root, "site-src"), web = path.join(root, "web");
const read = (...p) => fs.readFileSync(path.join(...p), "utf8");
const box = { window: {} }; vm.runInNewContext(read(web, "app", "data.js"), box);
const K = box.window.KARASU, companies = JSON.parse(read(web, "app", "companies.json")).rows.length;
// Only points that carry a source and a date are shown anywhere, so they are the only ones counted.
const n = { points: String(K.points.filter((p) => p.hot).length), live: String(K.points.filter((p) => p.hot).length), companies: companies.toLocaleString("en-US"), sources: String(K.sources.length), latest_when: "", latest_text: "" };
// the newest dated entry, whatever order the list is in. The live page asks /api/stats and shows anything newer.
const top = newest(K.feed); if (top) { n.latest_when = top[0]; n.latest_text = top[2]; }
// The maker's note on the front page and the About page. Plain words in site-src/founder.json, so they can be changed without touching a page.
const founder = JSON.parse(read(src, "founder.json")); n.founder_note = founder.note; n.founder_sig = founder.sig; n.about = founder.about.map((t) => `<p>${t}</p>`).join("\n");
// The changelog: product changes from site-src/changelog.json, then the newest dated entries on the map, facts only.
const esc = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const log = JSON.parse(read(src, "changelog.json")), deskName = (d) => (K.layers[d] || K.desks[d] && [K.desks[d].name] || [d])[0];
const recent = [...K.feed].filter((f) => f[0] && f[2] && whenValue(f[0])).sort((a, b) => whenValue(b[0]) - whenValue(a[0])).slice(0, 400);
const byDay = []; for (const f of recent) { const g = byDay.find((x) => x.when === f[0]); if (g) g.rows.push(f); else byDay.push({ when: f[0], rows: [f] }); }
n.changelog = (log.product.length ? `<h2>In the product</h2><ul>${log.product.map((x) => `<li><b>${esc(x[0])}</b>: ${esc(x[1])}</li>`).join("")}</ul>` : "")
  + `<h2>On the map</h2>` + byDay.slice(0, 20).map((g) => `<h3 style="margin-top:22px;font:500 13px var(--mono);color:var(--gold)">${esc(g.when)}</h3><ul>${g.rows.map((f) => `<li>${esc(f[2])} <span style="color:var(--dim)">${esc(deskName(f[1]))}</span></li>`).join("")}</ul>`).join("");
const fill = (s, vars) => s.replace(/\{\{(\w+)\}\}/g, (m, k) => (k in vars ? vars[k] : m));
const layout = read(src, "layout.html"), css = read(src, "site.css"), js = read(src, "site.js"), stone = read(src, "stone.js"), admin = read(src, "admin.js");
const pages = fs.readdirSync(path.join(src, "pages")).filter((f) => f.endsWith(".html")).map((f) => { const raw = read(src, "pages", f), m = /^<!--(\{.*?\})-->\n?/.exec(raw); return { ...JSON.parse(m[1]), body: fill(raw.slice(m[0].length), n) }; });

// 1. the real pages
fs.mkdirSync(path.join(web, "img"), { recursive: true });
for (const f of fs.readdirSync(path.join(src, "img"))) fs.copyFileSync(path.join(src, "img", f), path.join(web, "img", f));
fs.writeFileSync(path.join(web, "site.css"), css); fs.writeFileSync(path.join(web, "site.js"), js); fs.writeFileSync(path.join(web, "admin.js"), admin); fs.writeFileSync(path.join(web, "see.js"), read(src, "see.js"));
// the stone backdrop has one source: the site and the terminal each get a copy
fs.writeFileSync(path.join(web, "stone.js"), stone); fs.writeFileSync(path.join(web, "app", "stone.js"), stone);
for (const p of pages) fs.writeFileSync(path.join(web, p.file), fill(layout, { title: p.title, desc: p.desc, head: p.head || "", stone: p.stone || "hush", body: p.body, css: '<link rel="stylesheet" href="/site.css">', js: '<script src="/site.js"></script>\n' + (p.js ? `<script src="/${p.js}"></script>\n` : "") + '<script src="/stone.js"></script>' }));

// 2. one self-contained file to review the pages without a server
const b64 = {}, dataUri = (f) => b64[f] || (b64[f] = `data:image/jpeg;base64,${fs.readFileSync(path.join(src, "img", f)).toString("base64")}`);
const inlineImg = (h) => h.replace(/(src|srcset)="img\/([\w.-]+)"/g, (m, a, f) => `${a}="${dataUri(f)}"`);
const inlineCss = (c) => c.replace(/url\(img\/([\w.-]+)\)/g, (m, f) => `url(${dataUri(f)})`);
const sections = pages.filter((p) => !p.shell).map((p) => `<div class="pg" data-path="${p.path}" data-title="${p.title}" hidden>\n${inlineImg(p.body)}\n</div>`).join("\n");
const router = `<script>window.KARASU_PREVIEW=true;window.KARASU_STATS=${JSON.stringify({ points: Number(n.points), live: Number(n.live), tickers: Object.keys(K.tickers).length, sources: Number(n.sources), latest: { when: n.latest_when, text: n.latest_text } })};window.KARASU_TERMINAL="https://claude.ai/artifact/2rSHmrwCrhKmGkMzSSdLHG";
window.KARASU_ROUTE=function(href){var u=href.split("#"),p=u[0].split("?")[0]||"/",pg=document.querySelector('.pg[data-path="'+p+'"]')||document.querySelector('.pg[data-path="/404"]');
document.querySelectorAll(".pg").forEach(function(e){e.hidden=e!==pg});document.title=pg.dataset.title;var name=p==="/"?"home":p.slice(1);try{history.replaceState(null,"","#"+name)}catch(e){}
var t=u[1]&&document.getElementById(u[1]);if(t)t.scrollIntoView();else window.scrollTo(0,0);if(window.KARASU_SITE)window.KARASU_SITE.paint()};
document.addEventListener("click",function(e){var a=e.target.closest("a[href]");if(!a)return;var h=a.getAttribute("href");if(h.charAt(0)==="/"&&h.indexOf("/app")!==0){e.preventDefault();window.KARASU_ROUTE(h)}else if(h.charAt(0)==="#"){e.preventDefault();var t=document.getElementById(h.slice(1));if(t)t.scrollIntoView()}});
var start=location.hash.slice(1);window.KARASU_ROUTE(start&&start!=="home"?"/"+start:"/");
window.addEventListener("hashchange",function(){var h=location.hash.slice(1),p=h==="home"?"/":"/"+h;if(document.querySelector('.pg[data-path="'+p+'"]'))window.KARASU_ROUTE(p)});</script>`;
const banner = '<div style="background:rgba(9,8,12,.9);border-bottom:1px solid rgba(232,199,127,.16);padding:7px 20px;font:500 12px JetBrains Mono,monospace;color:#E8C77F;text-align:center">Preview of the public pages. Forms run against a stand-in, so nothing is saved. The real pages are served from the Karasu server.</div>';
fs.mkdirSync(path.join(root, "preview"), { recursive: true });
fs.writeFileSync(path.join(root, "preview", "site.html"), fill(layout, { title: "Karasu Site", desc: "Preview of the Karasu public pages.", head: "", stone: "tide", body: banner + sections, css: `<style>\n${inlineCss(css)}\n</style>`, js: `${router}\n<script>\n${js}\n</script>\n<script>\n${admin}\n</script>\n<script>\n${stone}\n</script>` }).replace("<main>", "<main>").replace(/<header class="top">/, '<header class="top" style="position:sticky">'));
console.log(`Built ${pages.length} pages into web/ and preview/site.html (${Math.round(fs.statSync(path.join(root, "preview", "site.html")).size / 1024)} KB). Stats: ${JSON.stringify({ points: n.points, companies: n.companies, sources: n.sources, latest: n.latest_when })}`);
