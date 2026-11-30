// Company filings from the SEC: the list a ticker page shows, read from EDGAR's formats.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startFilings, readForm4 } from "../server/filings.mjs";
import { fake } from "./fake-sources.mjs";
import { boot, account } from "./helpers.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "karasu-filings-"));
const NOW = () => Date.parse("2026-11-29T09:00:00Z");

test("a ticker's filings: events in plain words, reports, and insider trades read from the filing", async () => {
  const calls = [], dir = tmp(), f = startFilings({ env: { SEC_USER_AGENT: "Karasu test@example.com" }, dataDir: dir, fetchFn: fake(calls), now: NOW, gap: 0 });
  assert.equal(f.status().tickers, 0);
  const r = await f.company("pltr");
  assert.deepEqual([r.ok, r.symbol, r.cik, r.name], [true, "PLTR", 1321655, "Palantir Technologies Inc."]);
  assert.deepEqual(r.events.map((e) => [e.when, e.form, e.what, e.results]), [["Nov 3rd, 2026", "8-K", ["Results of operations"], true], ["Oct 2nd, 2026", "8-K", ["Director or officer change", "Disclosure to all investors at once"], false]], "the exhibits item is dropped, and an event from over a year ago is left out");
  assert.equal(r.events[0].url, "https://www.sec.gov/Archives/edgar/data/1321655/000132165526000101/pltr-8k.htm".replace("000101", "000099"));
  assert.deepEqual(r.reports.map((x) => [x.form, x.kind, x.period]), [["10-Q", "Quarterly report", "Sep 30th, 2026"], ["10-K", "Annual report", "Dec 31st, 2025"]]);
  assert.equal(r.insidersIn120Days, 2);
  assert.deepEqual([r.insiders[0].when, r.insiders[0].owner, r.insiders[0].role, r.insiders[0].market], ["Nov 20th, 2026", "Karp Alexander C.", "Chief Executive Officer", true]);
  assert.equal(r.insiders[0].text, "sold 40,000 shares at $151.00, about $6.04M; exercised options for 40,000 shares");
  assert.deepEqual([r.insiders[1].owner, r.insiders[1].text, r.insiders[1].url.endsWith("xslF345X05/wk-form4_2.xml")], ["", "", true], "a filing that could not be read is still listed, with its link");
  assert.equal(calls.filter((u) => u.includes("wk-form4_1.xml"))[0], "https://www.sec.gov/Archives/edgar/data/1321655/000132165526000111/wk-form4_1.xml", "the filing itself is asked for, not the styled page");
  const before = calls.length; assert.equal((await f.company("PLTR")).cik, 1321655); assert.equal(calls.length, before, "a second ask within half an hour costs the SEC nothing");
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, "sec-tickers.json"), "utf8")).by.PLTR[0], 1321655);
  assert.deepEqual([f.status().tickers, f.status().kept], [3, 1]);
});

test("tickers the SEC does not know, bad input and an SEC outage each get a plain answer", async () => {
  const f = startFilings({ env: { SEC_USER_AGENT: "Karasu test@example.com" }, dataDir: tmp(), fetchFn: fake(), now: NOW, gap: 0 });
  assert.deepEqual([(await f.company("/CL")).status, (await f.company("")).status, (await f.company("<script>")).status], [400, 400, 400]);
  assert.deepEqual([(await f.company("NOPE")).status, (await f.company("NOPE")).error], [404, "The SEC has no filer under this ticker."]);
  assert.deepEqual([(await f.company("GONE")).status, (await f.company("GONE")).error], [502, "The SEC has no filings page for this company."]);
  assert.equal((await f.company("BRK.B")).status, 502, "a class share is matched under the SEC's spelling, BRK-B, then asked for");
  const down = startFilings({ env: { SEC_USER_AGENT: "no contact here" }, dataDir: tmp(), fetchFn: fake(), now: NOW, gap: 0 });
  assert.deepEqual([(await down.company("PLTR")).status, (await down.company("PLTR")).error], [502, "The SEC ticker list did not load. Try again in a minute."]);
});

test("a Form 4 is read whatever mix of transactions it holds", () => {
  assert.equal(readForm4("<html>not a form</html>"), null);
  const buy = readForm4("<rptOwnerName>Doe Jane</rptOwnerName><isDirector>true</isDirector><nonDerivativeTransaction><transactionCode>P</transactionCode><transactionShares><value>1,500</value></transactionShares><transactionPricePerShare><value>20.5</value></transactionPricePerShare></nonDerivativeTransaction>");
  assert.deepEqual([buy.owner, buy.role, buy.text, buy.market], ["Doe Jane", "Director", "bought 1,500 shares at $20.50, about $31K", true]);
  const award = readForm4("<rptOwnerName>Roe Sam</rptOwnerName><isOfficer>1</isOfficer><nonDerivativeTransaction><transactionCode>A</transactionCode><transactionShares><value>900</value></transactionShares></nonDerivativeTransaction><nonDerivativeTransaction><transactionCode>F</transactionCode><transactionShares><value>300</value></transactionShares><transactionPricePerShare><value>10</value></transactionPricePerShare></nonDerivativeTransaction>");
  assert.deepEqual([award.role, award.market, award.text], ["Officer", false, "was awarded 900 shares; had withheld for tax 300 shares at $10.00, about $3K"]);
  assert.equal(readForm4("<rptOwnerName>Fund LP</rptOwnerName><isTenPercentOwner>1</isTenPercentOwner>").text, "reported holdings, no share transaction");
});

test("the filings route needs a sign-in, serves both plans, and limits how fast one account can ask", async () => {
  const s = await boot({ SEC_USER_AGENT: "Karasu test@example.com" }, { feedOptions: { auto: false, fetchFn: fake(), pause: async () => {} } });
  assert.equal((await s.client().get("/api/filings/PLTR")).status, 401);
  const c = s.client(); await c.post("/api/auth/signup", account(1));
  assert.deepEqual((await c.get("/api/feeds")).json.extras, []);
  const r = await c.get("/api/filings/PLTR"); assert.equal(r.status, 200); assert.equal(r.json.events.length, 2); assert.match(r.headers.get("cache-control"), /private/);
  assert.deepEqual((await c.get("/api/feeds")).json.extras, ["sec"], "the page is told the SEC list is in hand");
  assert.equal((await c.get("/api/filings/NOPE")).status, 404); assert.equal((await c.get("/api/filings/%2FCL")).status, 400);
  let last = 200; for (let i = 0; i < 40; i++) last = (await c.get("/api/filings/PLTR")).status; assert.equal(last, 429);
  s.close();
});
