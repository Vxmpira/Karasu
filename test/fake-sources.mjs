// Stand-ins for the outside services, answering in each one's real shape. Used by the tests and by manual checks.
export const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });
export const NOW = () => new Date("2026-11-29T09:00:00Z");
export function fake(calls = []) {
  let tapeCalls = 0; // the live board moves a tick on every call, so a page can be seen updating
  return async (url, opts = {}) => {
    calls.push(url);
    if (url.includes("api.census.gov/data/timeseries/intltrade/")) {
      // The shape the Census guide documents: a header row, then one row per port, every value a string. A month not out yet is a 204 with no body.
      const u = new URL(url), month = u.searchParams.get("time"), fields = u.searchParams.get("get").split(","), imports = url.includes("/imports/"), key = u.searchParams.get("key");
      if (key === "census-not-activated") return json("<html><body><h1>Invalid Key</h1><p>A valid <em>key</em> must be included with each data API request.</p></body></html>");
      if (key === "census-lean-key" && fields.includes("CNT_VAL_MO")) return json("error: unknown variable 'CNT_VAL_MO'", 400);
      if (month > "2026-09") return json("", 204);
      const y = month.startsWith("2026") ? 1 : 0.9, ports = [["2704", "LOS ANGELES, CA", 20e9, 18e9, 2.4e9], ["2720", "LOS ANGELES INTERNATIONAL AIRPORT, CA", 9e9, 0, 0], ["2709", "LONG BEACH, CA", 10e9, 9.5e9, 2.0e9], ["4601", "NEWARK, NJ", 16e9, 12e9, 1.6e9], ["1703", "SAVANNAH, GA", 9e9, 8e9, 1.5e9], ["5301", "HOUSTON, TX", 8e9, 5e9, 1.1e9], ["2304", "LAREDO, TX", 17e9, 0, 0], ["3801", "DETROIT, MI", 11e9, 0, 0]];
      const cell = (p, f) => String(Math.round((f === "GEN_VAL_MO" ? p[2] : f === "ALL_VAL_MO" ? p[2] * 0.6 : f === "VES_VAL_MO" ? p[3] * 1.2 : f === "CNT_VAL_MO" ? p[3] : f === "CNT_WGT_MO" ? p[4] : 0) * y));
      return json([[...fields, "time"], ...ports.map((p) => [...fields.map((f) => (f === "PORT" ? p[0] : f === "PORT_NAME" ? p[1] : cell(p, f))), month])]);
    }
    if (url.includes("publicreporting.cftc.gov")) return json([
      { cftc_contract_market_code: "067651", market_and_exchange_names: "WTI-PHYSICAL - NEW YORK MERCANTILE EXCHANGE", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "250000", m_money_positions_short_all: "70000", open_interest_all: "1900000", prod_merc_positions_long: "300000", prod_merc_positions_short: "760000", swap_positions_long_all: "500000", swap__positions_short_all: "220000", other_rept_positions_long: "120000", other_rept_positions_short: "90000" },
      { cftc_contract_market_code: "054642", market_and_exchange_names: "BUTTER (CASH SETTLED) - CHICAGO MERCANTILE EXCHANGE", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "5", m_money_positions_short_all: "9", open_interest_all: "100" },
      { cftc_contract_market_code: "067651", report_date_as_yyyy_mm_dd: "2026-11-17T00:00:00.000", m_money_positions_long_all: "240000", m_money_positions_short_all: "72000", open_interest_all: "1880000", prod_merc_positions_long: "310000", prod_merc_positions_short: "750000", swap_positions_long_all: "495000", swap__positions_short_all: "225000" },
      { cftc_contract_market_code: "057642", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "90000", m_money_positions_short_all: "110000", open_interest_all: "350000" },
      { cftc_contract_market_code: "088691", market_and_exchange_names: "GOLD - COMMODITY EXCHANGE INC.", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "210000", m_money_positions_short_all: "30000", open_interest_all: "520000" },
      { cftc_contract_market_code: "002602", market_and_exchange_names: "CORN - CHICAGO BOARD OF TRADE", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "150000", m_money_positions_short_all: "260000", open_interest_all: "1500000" }]);
    if (url.includes("api.usaspending.gov/api/v2/search/spending_by_geography")) { const b = JSON.parse(opts.body); if (b.geo_layer !== "state" || b.scope !== "place_of_performance") return json({ detail: "bad request" }, 400);
      return json({ results: "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ").map((ab, i) => ({ shape_code: ab, display_name: ab, aggregated_amount: ab === "TX" ? 4.82e10 : 1e9 + i * 1e8, population: 1e6, per_capita: ab === "TX" ? 1580.5 : 900 })).concat([{ shape_code: "", display_name: "Unknown", aggregated_amount: 5 }]) }); }
    if (url.includes("api.usaspending.gov")) { const k = JSON.parse(opts.body).keyword; return json({ results: k === "LOCKHEED MARTIN" ? [{ name: "LOCKHEED MARTIN AERONAUTICS", recipient_level: "C", amount: 2e10 }, { name: "LOCKHEED MARTIN CORPORATION", recipient_level: "P", amount: 5.12e10 }] : k === "PALANTIR" ? [{ name: "PALANTIR USG, INC.", recipient_level: "R", amount: 9.5e8 }] : k === "BWX TECHNOLOGIES" ? [{ name: "BWX TECHNOLOGIES, INC.", recipient_level: "P", amount: 1.44e8 }] : k === "BWXT" ? [{ name: "BWXT NUCLEAR OPERATIONS GROUP, INC.", recipient_level: "C", amount: 2.3e9 }, { name: "BWXT ZERO", recipient_level: "C", amount: 0 }] : [] }); }
    if (url.includes("api.eia.gov") && /RBRTE|RWTC|RNGWHHD/.test(url)) {
      if (!url.includes("api_key=eia-secret-key")) return json({ error: "bad key" }, 403);
      // 260 days of spot prices ending Nov 27th, newest first, with a clear high and low. Gas answers with an old series, as if the date filter had been ignored.
      const end = Date.parse(url.includes("RNGWHHD") ? "2026-09-30" : "2026-11-27"), base = url.includes("RWTC") ? 70 : 80;
      return json({ response: { data: Array.from({ length: 260 }, (_, i) => ({ period: new Date(end - i * 864e5).toISOString().slice(0, 10), value: i === 28 ? "114.29" : i === 240 ? 59.32 : (base + 12 * Math.sin(i / 37)).toFixed(2) })).concat([{ period: "2026-11-28", value: null }]) } });
    }
    if (url.includes("api.eia.gov")) { if (!url.includes("api_key=eia-secret-key")) return json({ error: "bad key" }, 403); return json({ response: { data: url.includes("WPULEUS3") ? [{ period: "2026-11-20", value: "92.3" }, { period: "2026-11-13", value: 91.1 }] : [{ period: "2026-11-13", value: 424100 }, { period: "2026-11-20", value: "421000" }] } }); }
    if (url.includes("api.stlouisfed.org")) return json({ observations: [{ date: "2026-11-27", value: "." }, { date: "2026-11-20", value: "121.84" }, { date: "2026-11-19", value: "121.5" }] });
    if (url.includes("markets.newyorkfed.org")) return json({ refRates: url.includes("effr") ? [{ effectiveDate: "2026-11-25", percentRate: 3.83 }, { effectiveDate: "2026-11-27", type: "EFFR", percentRate: 3.88, targetRateFrom: 3.75, targetRateTo: 4.0, volumeInBillions: 98 }] : [{ effectiveDate: "2026-11-27", percentRate: 3.91 }] });
    if (url.includes("home.treasury.gov")) { const d = (date, m3, y2, y10, y30) => `<entry><content><m:properties><d:NEW_DATE m:type="Edm.DateTime">${date}T00:00:00</d:NEW_DATE><d:BC_3MONTH m:type="Edm.Double">${m3}</d:BC_3MONTH><d:BC_2YEAR m:type="Edm.Double">${y2}</d:BC_2YEAR><d:BC_10YEAR m:type="Edm.Double">${y10}</d:BC_10YEAR><d:BC_30YEAR m:type="Edm.Double">${y30}</d:BC_30YEAR></m:properties></content></entry>`; return json(url.endsWith("202611") ? `<feed>${d("2026-11-25", 3.9, 3.62, 4.25, 4.8)}${d("2026-11-27", 3.88, 3.6, 4.21, 4.79)}</feed>` : "<feed></feed>"); }
    if (url.includes("fiscaldata.treasury.gov")) return json({ data: [{ record_date: "2026-11-26", tot_pub_debt_out_amt: "39412000000000.10" }, { record_date: "2026-11-25", tot_pub_debt_out_amt: "39400500000000.00" }] });
    if (url.includes("api.bls.gov") && /LASST/.test(String(opts.body))) { const b = JSON.parse(opts.body); if (b.seriesid.length > (b.registrationkey ? 50 : 25)) return json({ status: "REQUEST_NOT_PROCESSED", message: ["too many series"] });
      return json({ status: "REQUEST_SUCCEEDED", Results: { series: b.seriesid.map((id) => ({ seriesID: id, data: id === "LASST480000000000003" ? [{ year: "2026", period: "M09", periodName: "September", value: "4.0" }, { year: "2026", period: "M10", periodName: "October", value: "4.1" }, { year: "2026", period: "M13", periodName: "Annual", value: "9.9" }] : [{ year: "2026", period: "M10", periodName: "October", value: "3.5" }] })) } }); }
    if (url.includes("api.bls.gov")) { const b = JSON.parse(opts.body), m = (year, mo, value) => ({ year: String(year), period: "M" + String(mo).padStart(2, "0"), periodName: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][mo - 1], value: String(value) });
      return json({ status: "REQUEST_SUCCEEDED", registered: Boolean(b.registrationkey), version: url.includes("/v2/") ? 2 : 1, Results: { series: [
        { seriesID: "LNS14000000", data: [m(2026, 10, 4.4), m(2026, 9, 4.3), { year: "2026", period: "M13", periodName: "Annual", value: "4.2" }] },
        { seriesID: "CES0000000001", data: [m(2026, 10, 160119), m(2026, 9, 160000), m(2026, 8, 160050)] },
        { seriesID: "CUUR0000SA0", data: [m(2026, 10, 334.2), m(2026, 9, 333.9), m(2025, 10, "-"), m(2025, 9, 324.8)] },
        { seriesID: "CUUR0000SA0L1E", data: [m(2026, 10, 340.0), m(2026, 9, 339.0), m(2025, 10, 330.1), m(2025, 9, 329.5)] },
        { seriesID: "CES0500000003", data: [] }] } }); }
    if (url.includes("quickstats.nass.usda.gov")) { const r = (short_desc, year, ref, Value, extra = {}) => ({ short_desc, year, reference_period_desc: ref, Value, domaincat_desc: "FEEDLOT CAPACITY: (1,000 OR MORE HEAD)", ...extra });
      if (url.includes("agg_level_desc=STATE")) return url.includes("state_alpha=NE&state_alpha=KS&state_alpha=TX") ? json({ data: [r("CATTLE, ON FEED - INVENTORY", 2026, "FIRST OF NOV", "2,570,000", { state_alpha: "NE" }), r("CATTLE, ON FEED - INVENTORY", 2025, "FIRST OF NOV", "2,640,000", { state_alpha: "NE" }), r("CATTLE, ON FEED - INVENTORY", 2026, "FIRST OF NOV", "2,700,000", { state_alpha: "TX" })] }) : json({}, 400);
      // "on feed" is a production practice here, as in the real records: asking for it as a class is an invalid query. One key makes the first way fail too
      if (url.includes("class_desc=") || (url.includes("nass-like-key") && url.includes("prodn_practice_desc="))) return json({ error: ["bad request - invalid query"] }, 400);
      return json({ data: [r("CATTLE, STEERS, ON FEED - INVENTORY", 2026, "FIRST OF NOV", "7,000,000"), r("CATTLE, ON FEED - INVENTORY", 2026, "FIRST OF NOV", "11,590,000"), r("CATTLE, ON FEED - INVENTORY", 2026, "FIRST OF NOV", "900,000", { domaincat_desc: "FEEDLOT CAPACITY: (1,000 TO 1,999 HEAD)" }), r("CATTLE, ON FEED - PLACEMENTS, NET, MEASURED IN HEAD", 2026, "OCT", "1,890,000"), r("CATTLE, ON FEED - INVENTORY", 2025, "FIRST OF NOV", "11,706,000"), r("CATTLE, ON FEED - INVENTORY", 2026, "FIRST OF JAN", "14,000,000", { domaincat_desc: "NOT SPECIFIED" }), r("CATTLE, ON FEED - INVENTORY", 2026, "YEAR", "1"), r("CATTLE, ON FEED - PLACEMENTS, MEASURED IN HEAD", 2026, "OCT", "1,950,000"), r("CATTLE, ON FEED - PLACEMENTS, MEASURED IN HEAD", 2025, "OCT", "2,040,000"), r("CATTLE, ON FEED - SALES FOR SLAUGHTER, MEASURED IN HEAD", 2026, "OCT", " (D)")] }); }
    if (url.includes("korvus.test/api/feed/tape") || url.includes("korvus.test//api/feed/tape")) {
      if ((opts.headers || {})["X-Karasu-Key"] !== "karasu-shared-key-000") return json({ error: "forbidden" }, 403);
      // closed: the weekend. fresh: just restarted, no delayed tape yet. empty: nothing on the board at all.
      // old: a Korvus from before it sent each contract's last trade time and the energy and livestock contracts.
      const closed = url.includes("closed"), fresh = url.includes("fresh"), empty = url.includes("empty"), old = url.includes("old"), step = tapeCalls++ * 0.25, now = 1795875305.2;
      const at = (secsAgo) => (old ? {} : { ts: now - (closed ? 151200 : secsAgo) });
      const live = empty ? {} : { MES: { price: 6891 + step, chg_pct: 0.4284, high: 6901.5, low: 6850, open: 6861, prev_close: 6861.6, ...at(0.8) }, MNQ: { price: 25110.5 + step, chg_pct: -0.2, high: 25200, low: 25040.25, open: 25150, prev_close: 25160.75, ...at(0.8) }, CL: { price: 61.31, chg_pct: -1.0, high: 62.4, low: 60.9, open: 61.9, prev_close: 61.93, ...at(30) }, "6E": { price: 1.08461, chg_pct: 0 }, GC: { price: null },
        ...(old ? {} : { BZ: { price: 65.02, chg_pct: -0.8, high: 65.9, low: 64.7, ...at(400) }, NG: { price: 4.523, chg_pct: 1.21, high: 4.6, low: 4.41, ...at(2) }, ZC: { price: 450.25, chg_pct: 0.5, high: 452, low: 447.5, ...at(3) }, LE: { price: 228.45, chg_pct: 0.3, high: 229.1, low: 227.6, ...at(68700) } }) };
      const delayed = fresh || empty ? {} : { MES: { price: 6885, chg_pct: 0.341, high: 6901.5, low: 6850, open: 6861, prev_close: 6861.6, delayed_asof: 1795874400 }, CL: { price: 61.18, chg_pct: -1.204, high: 62.4, low: 60.9, open: 61.9, prev_close: 61.93, delayed_asof: 1795874400 }, MNQ: { price: 25100 }, ...(old ? {} : { NG: { price: 4.49, chg_pct: 0.47, high: 4.6, low: 4.41, delayed_asof: 1795874400 } }) };
      // carry: cattle and hogs have not traded this session, so Korvus hands over their last settlement on both boards
      if (url.includes("carry")) for (const b of [live, delayed]) { b.GF = { price: 328.925, closed: true, basis: "settle", session: "2026-11-27" }; b.HE = { price: 57.375, closed: true, basis: "close", session: null }; }
      return json({ live, delayed, meta: { provider: "databento", delay_min: 15, server_ts: now, futures_session: closed ? "closed" : "rth", bar_age_s: closed ? 151200 : 0.8, holiday: null } });
    }
    if (url.includes("korvus.test")) return json(url.includes("live=1") ? { quotes: { CL: { price: 61.2, chg_pct: 0.5, delayed_asof: 1795874400 } }, meta: { tier: "pro", delayed: false, delay_min: 0 } } : { quotes: { MES: { price: 6890.25, chg_pct: 0.4172, high: 6901.5, low: 6850, open: 6861, prev_close: 6861.6, delayed_asof: 1795874400 }, CL: { price: 61.18, chg_pct: -1.204, high: 62.4, low: 60.9, open: 61.9, prev_close: 61.93, delayed_asof: 1795874400 }, "6E": { price: 1.08455, chg_pct: 0, delayed_asof: 1795874400 }, GC: { price: null } }, meta: { tier: "free", delayed: true, delay_min: 15, provider: "databento-delayed" } });
    if (url.includes("api.worldbank.org")) { const id = (/indicator\/([A-Z.]+)/.exec(url) || [])[1], v = { "NY.GDP.MKTP.CD": 2.9e13, "NY.GDP.MKTP.KD.ZG": 2.8, "FP.CPI.TOTL.ZG": 2.9, "SL.UEM.TOTL.ZS": 4.1, "SP.POP.TOTL": 3.4e8, "NE.TRD.GNFS.ZS": 25.2 }[id];
      if (id === "NE.TRD.GNFS.ZS") return json([{ message: "down" }], 500);
      const named = [["USA", "United States"], ["RUS", "Russian Federation"], ["KOR", "Korea, Rep."], ["DEU", "Germany"], ["WLD", "World"], ["EAS", "East Asia & Pacific"]];
      return json([{ page: 1, pages: 1, per_page: 400, total: 70 }, named.map(([iso, name], i) => ({ indicator: { id }, country: { id: iso.slice(0, 2), value: name }, countryiso3code: iso, date: "2025", value: iso === "DEU" && id === "SL.UEM.TOTL.ZS" ? null : v * (1 + i / 10) })).concat(Array.from({ length: 60 }, (_, i) => ({ indicator: { id }, country: { id: "X" + i, value: "Land " + i }, countryiso3code: "L" + String(i).padStart(2, "0"), date: "2024", value: i + 1 })))]); }
    if (url.includes("sec.gov/files/company_tickers_exchange.json")) return opts.headers && /@/.test(opts.headers["User-Agent"] || "") ? json({ fields: ["cik", "name", "ticker", "exchange"], data: [[1321655, "Palantir Technologies Inc.", "PLTR", "Nasdaq"], [1067983, "BERKSHIRE HATHAWAY INC", "BRK-B", "NYSE"], [999999, "Gone Corp", "GONE", "NYSE"]] }) : json({}, 403);
    if (url.includes("data.sec.gov/submissions/CIK0001321655.json")) return json({ cik: "1321655", name: "Palantir Technologies Inc.", filings: { recent: {
      accessionNumber: ["0001321655-26-000111", "0001321655-26-000110", "0001321655-26-000101", "0001321655-26-000099", "0001321655-26-000090", "0001321655-26-000050", "0001321655-25-000004"],
      filingDate: ["2026-11-20", "2026-11-19", "2026-11-03", "2026-11-03", "2026-10-02", "2026-02-17", "2025-09-01"], reportDate: ["2026-11-18", "2026-11-17", "2026-09-30", "2026-11-03", "2026-10-01", "2025-12-31", "2025-08-30"],
      form: ["4", "4", "10-Q", "8-K", "8-K", "10-K", "8-K"], primaryDocument: ["xslF345X05/wk-form4_1.xml", "xslF345X05/wk-form4_2.xml", "pltr-20260930.htm", "pltr-8k.htm", "pltr-8k2.htm", "pltr-20251231.htm", "old.htm"],
      items: ["", "", "", "2.02,9.01", "5.02,7.01", "", "8.01"] } } });
    if (url.includes("data.sec.gov/submissions/CIK0000999999.json")) return json({}, 404);
    if (url.includes("/Archives/edgar/data/1321655/000132165526000111/wk-form4_1.xml")) return { ok: true, status: 200, headers: new Headers(), json: async () => ({}), text: async () => `<?xml version="1.0"?><ownershipDocument><reportingOwner><reportingOwnerId><rptOwnerName>Karp Alexander C.</rptOwnerName></reportingOwnerId><reportingOwnerRelationship><isDirector>1</isDirector><isOfficer>1</isOfficer><officerTitle>Chief Executive Officer</officerTitle></reportingOwnerRelationship></reportingOwner><nonDerivativeTable>
      <nonDerivativeTransaction><transactionDate><value>2026-11-18</value></transactionDate><transactionCoding><transactionFormType>4</transactionFormType><transactionCode>S</transactionCode></transactionCoding><transactionAmounts><transactionShares><value>30000</value></transactionShares><transactionPricePerShare><value>150.00</value></transactionPricePerShare><transactionAcquiredDisposedCode><value>D</value></transactionAcquiredDisposedCode></transactionAmounts></nonDerivativeTransaction>
      <nonDerivativeTransaction><transactionCoding><transactionCode>S</transactionCode></transactionCoding><transactionAmounts><transactionShares><value>10000</value></transactionShares><transactionPricePerShare><value>154.00</value></transactionPricePerShare></transactionAmounts></nonDerivativeTransaction>
      <nonDerivativeTransaction><transactionCoding><transactionCode>M</transactionCode></transactionCoding><transactionAmounts><transactionShares><value>40000</value></transactionShares><transactionPricePerShare><value>0</value></transactionPricePerShare></transactionAmounts></nonDerivativeTransaction></nonDerivativeTable></ownershipDocument>` };
    // Crown's keyed door for the reader. The host picks how the stand-in behaves, so each rule of the reader can be seen at work.
    if (/crown\.test\/api\/feed\/read$/.test(url)) {
      const host = new URL(url).hostname, kind = host.split(".")[0], body = JSON.parse(opts.body), msg = body.message, say = (text) => json({ text, room: "deep-logic" });
      if (kind === "old") return json({ error: "not_found", message: "No such endpoint." }, 404);
      if ((opts.headers || {})["X-Karasu-Key"] !== "karasu-reader-shared-key-0000") return json({ error: "forbidden" }, 403);
      if (kind === "asleep") return json({ error: "rooms_off", message: "The room engine is not set up on this box." }, 503);
      if (opts.method !== "POST" || !/^\w+-(draft|review)$/.test(body.tag) || typeof msg !== "string") return json({ error: "bad_message" }, 400);
      if (msg.startsWith("You approve desk reads")) return say(JSON.stringify(kind === "strict" ? { approve: false, reason: "The second sentence claims more than the figures show." } : { approve: true, reason: "Every claim follows from the figures." }));
      const figs = [...msg.matchAll(/^\d+\. (.+?): (.+?) \(/gm)].map((m) => [m[1], m[2]]), again = msg.includes("Your last draft was turned down");
      const draft = { label: "Figures agree for now", tone: "flat", weight: "Medium", horizon: "Weeks",
        text: `${figs[0][0]} stands at ${figs[0][1]}, and ${figs[1][0]} stands at ${figs[1][1]}. Read together they do not point to a change yet.`,
        checks: [`Watch whether ${figs[0][0]} moves in its next release.`, "A move in the opposite direction by the second figure would change this read."] };
      if (kind === "loose" && !again) draft.text += " That is about 77.7% of the usual level.";
      if (kind === "pushy") draft.text += " You should buy before the next report.";
      return say(kind === "think" ? `<think>The figures are few. I will keep it short: 12345.</think>\n\`\`\`json\n${JSON.stringify(draft, null, 1)}\n\`\`\`` : JSON.stringify(draft));
    }
    // Stripe. Checkout and the billing portal answer with a page to send the customer to.
    if (url.startsWith("https://api.stripe.com/v1/")) {
      if ((opts.headers || {}).Authorization !== "Bearer sk_test_karasu_0000") return json({ error: { message: "Invalid API Key provided" } }, 401);
      const p = new URLSearchParams(opts.body);
      if (url.endsWith("/checkout/sessions")) {
        if (p.get("mode") !== "subscription" || !p.get("line_items[0][price]") || p.get("line_items[0][quantity]") !== "1" || !p.get("client_reference_id") || p.get("subscription_data[metadata][karasu_user]") !== p.get("client_reference_id")) return json({ error: { message: "bad session" } }, 400);
        return json({ id: "cs_test_1", url: `https://checkout.stripe.test/c/cs_test_1?price=${p.get("line_items[0][price]")}&who=${p.get("customer") || p.get("customer_email")}&back=${encodeURIComponent(p.get("success_url"))}` });
      }
      if (url.endsWith("/billing_portal/sessions")) return p.get("customer") ? json({ id: "bps_1", url: `https://billing.stripe.test/p/${p.get("customer")}` }) : json({ error: { message: "no customer" } }, 400);
      return json({ error: { message: "unknown route" } }, 404);
    }
    return json({}, 404);
  };
}

