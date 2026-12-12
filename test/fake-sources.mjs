// Stand-ins for the outside services, answering in each one's real shape. Used by the tests and by manual checks.
export const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });
export const NOW = () => new Date("2026-11-29T09:00:00Z");
export function fake(calls = []) {
  let tapeCalls = 0; // the live board moves a tick on every call, so a page can be seen updating
  let ofacCalls = 0; // the sanctions list gains one ship on its second reading, so an addition can be seen
  return async (url, opts = {}) => {
    calls.push(url);
    /* ---- the three keyed sources: wildfires, UN trade and patents, each in the shape its service documents ---- */
    if (url.includes("firms.modaps.eosdis.nasa.gov/api/area/csv/")) { if (!url.includes("/firms-secret-key/")) return json("Invalid MAP_KEY.");
      const h = "latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight";
      const f = (lat, lon, conf, frp, date, time) => `${lat},${lon},330.1,0.4,0.37,${date},${time},N,VIIRS,${conf},2.0NRT,290.2,${frp},D`;
      return json([h, f(38.9, -120.4, "h", 41.2, "2026-11-28", "2054"), f(39.1, -121.0, "n", 8.5, "2026-11-28", "2054"), f(-9.5, -55.2, "h", 212.7, "2026-11-29", "0412"), f(-9.6, -55.1, "n", 15.0, "2026-11-29", "0412"),
        f(-25.0, 135.0, "l", 3.1, "2026-11-29", "0842"), f(10.0, -30.0, "n", 2.0, "2026-11-29", "0130"), "bad,row"].join("\n") + "\n"); }
    if (url.includes("comtradeapi.un.org/data/v1/get/C/M/HS")) { if ((opts.headers || {})["Ocp-Apim-Subscription-Key"] !== "comtrade-secret-key") return json({ statusCode: 401, message: "Access denied due to invalid subscription key." }, 401);
      const u = new URL(url), periods = u.searchParams.get("period").split(","), data = [], base = { 156: [3.0e11, 2.2e11, 4.5e10], 276: [1.4e11, 1.2e11, 1.3e10], 392: [6.0e10, 6.2e10, 1.1e10] };
      for (const [rep, [x, m, us]] of Object.entries(base)) for (const per of periods) { if (per > (rep === "156" ? "202610" : "202609")) continue; const g = per.startsWith("2026") ? 1.1 : 1;
        const row = (partnerCode, flowCode, v) => ({ typeCode: "C", freqCode: "M", refPeriodId: Number(per + "01"), period: per, reporterCode: Number(rep), partnerCode, partner2Code: 0, flowCode, cmdCode: "TOTAL", customsCode: "C00", motCode: 0, primaryValue: Math.round(v * g) });
        data.push(row(0, "X", x), row(0, "M", m), row(842, "X", us), { ...row(0, "X", 1), customsCode: "C01" }); }
      return json({ elements: [], count: data.length, data, error: "" }); }
    if (url.includes("api.uspto.gov/api/v1/patent/applications/search")) { if ((opts.headers || {})["X-API-KEY"] !== "uspto-secret-key") return json({ code: 403, message: "Forbidden" }, 403);
      const q = new URL(url).searchParams.get("q") || "";
      if (!q) return json({ count: 27125, patentFileWrapperDataBag: [{ applicationNumberText: "17000000", applicationMetaData: { inventionTitle: "ANY", grantDate: "2026-11-24", patentNumber: "12499999" } }] });
      if (q.includes("Apple")) return json({ count: 212, patentFileWrapperDataBag: [{ applicationNumberText: "18000001", applicationMetaData: { inventionTitle: "Electronic  device with a folding display", grantDate: "2026-11-24", patentNumber: "12500001", firstApplicantName: "Apple Inc." } }] });
      if (q.includes("Intel")) return json({ count: 80, patentBag: [{ inventionTitle: "Chip package with stacked dies", grantDate: "2026-11-17", patentNumber: "12400002" }] });
      if (q.includes("NVIDIA")) return json({ code: 404, message: "No matching records found" }, 404);
      if (q.includes("Samsung")) return json({ code: 500, message: "Internal error" }, 500);
      return json({ count: 40, patentFileWrapperDataBag: [] }); }
    /* ---- the sources added in the second round: each answers in the shape its own service documents ---- */
    if (url.includes("earthquake.usgs.gov")) { const q = (id, mag, place, when, lon, lat, depth, more = {}) => ({ type: "Feature", id, properties: { mag, place, time: Date.parse(when), type: "earthquake", tsunami: 0, alert: null, url: "https://earthquake.usgs.gov/earthquakes/eventpage/" + id, ...more }, geometry: { type: "Point", coordinates: [lon, lat, depth] } });
      return json({ type: "FeatureCollection", metadata: { generated: Date.parse("2026-11-29T08:55:00Z") }, features: [q("us1", 6.4, "88 km E of Hualien City, Taiwan", "2026-11-28T03:10:00Z", 122.5, 23.9, 18, { alert: "yellow" }), q("us2", 5.1, "south of Tonga", "2026-11-27T11:00:00Z", -175.2, -24.1, 35), q("ci3", 4.7, "12 km SW of Long Beach, CA", "2026-11-26T19:30:00Z", -118.3, 33.7, 9), q("blast", 4.6, "a quarry", "2026-11-26T10:00:00Z", -110, 40, 0, { type: "quarry blast" }), q("bad", null, "no magnitude", "2026-11-26T10:00:00Z", 10, 10, 5)] }); }
    if (url.includes("api.weather.gov/alerts/active")) { const a = (event, severity, UGC, ends, more = {}) => ({ type: "Feature", geometry: null, properties: { event, severity, status: "Actual", messageType: "Alert", ends, geocode: { UGC, SAME: [] }, ...more } });
      return json({ type: "FeatureCollection", updated: "2026-11-29T08:50:00+00:00", features: [a("Winter Storm Warning", "Severe", ["MNZ001", "MNZ002", "WIZ010"], "2026-11-30T12:00:00-06:00"), a("Winter Storm Warning", "Severe", ["MNZ002", "MNZ003"], "2026-11-30T18:00:00-06:00"), a("Freeze Warning", "Moderate", ["TXZ213", "TXZ214"], "2026-11-30T09:00:00-06:00"), a("Red Flag Warning", "Severe", ["CAZ241"], null),
        a("Small Craft Advisory", "Minor", ["GMZ335"], null), a("Hurricane Warning", "Extreme", ["AMZ650"], null), a("Blizzard Warning", "Extreme", ["NDZ001"], null, { messageType: "Cancel" }), a("Ice Storm Warning", "Severe", ["OKZ001"], null, { status: "Test" })] }); }
    if (url.includes("api.eia.gov/v2/electricity/rto/region-data")) { if (!url.includes("api_key=eia-secret-key")) return json({ error: "bad key" }, 403);
      const ids = [...decodeURIComponent(url).matchAll(/facets\[respondent\]\[\]=([A-Z0-9]+)/g)].map((m) => m[1]), base = { US48: 420000, ERCO: 52000, PJM: 95000, MISO: 78000, CISO: 27000, NYIS: 17000, ISNE: 13000, SWPP: 31000 }, end = Date.parse("2026-11-29T07:00:00Z"), data = [];
      for (const id of ids) { if (id === "SWPP") continue; // one region has not reported, and is named as missing
        for (let i = 0; i < 60; i++) { const period = new Date(end - i * 3600000).toISOString().slice(0, 13), v = Math.round((base[id] || 10000) * (1 + 0.1 * Math.sin((i / 24) * 2 * Math.PI)) * (i < 24 ? 1.05 : 1));
          data.push({ period, respondent: id, type: "D", value: id === "NYIS" && i === 0 ? "0" : String(v) }, { period, respondent: id, type: "DF", value: String(Math.round(v * 0.98)) }); } }
      return json({ response: { total: data.length, data } }); }
    if (url.includes("api.eia.gov/v2/nuclear-outages")) return url.includes("api_key=eia-secret-key") ? json({ response: { data: [{ period: "2026-11-28", capacity: "97500", outage: "6100", percentOutage: "6.26" }, { period: "2026-11-27", capacity: "97500", outage: "5200", percentOutage: "5.33" }] } }) : json({ error: "bad key" }, 403);
    if (url.includes("stats.bis.org/api/v1/data/WS_CBPOL")) { // no header row; field 2 is the area, 11 the day, 12 the rate; the long text field is quoted and holds commas
      const days = (n) => Array.from({ length: n }, (_, i) => new Date(Date.parse("2026-11-27T00:00:00Z") - (n - 1 - i) * 864e5).toISOString().slice(0, 10)), d = days(120);
      const row = (area, day, v) => `D,${area},"Central bank policy rates - ${area} - Daily, end of period",368,0,"Official rate, as announced",A,F,N,PCT,${day},${v},A`;
      const s = (area, f) => d.map((day, i) => row(area, day, f(day, i))).join("\n");
      return json([s("US", (day) => (day < "2026-10-29" ? 4.125 : 3.875)), s("GB", () => 4), s("XM", () => 2), s("JP", (day) => (day < "2026-11-10" ? 0.5 : 0.75)), s("CA", () => 2.25), s("CH", () => 0), s("AU", () => 3.6), row("ZZ", "2026-11-27", 9), "D,KR,x,,,,,,,,2026-11-27,NaN,A"].join("\n")); }
    if (url.includes("api.fda.gov/drug/drugsfda.json")) { const sub = (type, date, more = {}) => ({ submission_type: type, submission_number: "1", submission_status: "AP", submission_status_date: date, review_priority: "STANDARD", ...more });
      return json({ meta: { last_updated: "2026-11-27", results: { total: 4 } }, results: [
        { application_number: "NDA299001", sponsor_name: "REGENERON PHARMACEUTICALS", submissions: [sub("ORIG", "20261118", { review_priority: "PRIORITY", submission_class_code_description: "Type 1 - New Molecular Entity" })], products: [{ brand_name: "TESTAVIR", active_ingredients: [{ name: "EXAMPLIMAB SODIUM" }] }] },
        { application_number: "BLA799002", sponsor_name: "SMALL BIOTECH CO", submissions: [sub("ORIG", "20261105")], products: [{ brand_name: "SAMPLEXA", active_ingredients: [{ name: "SAMPLIZUMAB" }] }] },
        { application_number: "ANDA299003", sponsor_name: "GENERIC MAKER LTD", submissions: [sub("ORIG", "20261120")], products: [{ brand_name: "IBUPROFEN" }] },
        { application_number: "NDA020001", sponsor_name: "PFIZER INC", submissions: [sub("ORIG", "20100101"), sub("SUPPL", "20261119")], products: [{ brand_name: "OLDDRUG" }] }] }); }
    if (url.includes("api.fda.gov/drug/enforcement.json")) return json({ results: [{ classification: "Class I", recalling_firm: "Baxter Healthcare Corporation", reason_for_recall: "Lack of sterility   assurance.", report_date: "20261125", recall_number: "D-0001-2027" }, { classification: "Class II", recalling_firm: "Other Firm", reason_for_recall: "Labeling", report_date: "20261124", recall_number: "D-0002-2027" }] });
    if (url.includes("api.fda.gov/device/enforcement.json")) return json({ error: { code: "NOT_FOUND", message: "No matches found!" } }, 404);
    if (url.includes("api.fda.gov/device/pma.json")) return json({ results: [{ pma_number: "P250012", supplement_number: "", applicant: "MEDTRONIC INC", trade_name: "EXAMPLE VALVE SYSTEM", decision_date: "2026-11-12", decision_code: "APPR" }, { pma_number: "P100001", supplement_number: "S012", applicant: "ABBOTT", trade_name: "OLD DEVICE", decision_date: "2026-11-13", decision_code: "APPR" }] });
    if (url.includes("treasury.gov/ofac/downloads/sdn.csv")) { const n = ofacCalls++, rows = [];
      for (let i = 1; i <= 1200; i++) rows.push(`${1000 + i},"EXAMPLE TRADING ${i}, LLC",-0- ,"SDGT",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- `);
      rows.push('36501,"OCEAN TEST","vessel","IRAN-EO13902",-0- ,"8P2574","Crude Oil Tanker",-0- ,-0- ,"Barbados",-0- ,"Vessel Registration Identification IMO 9255933; MMSI 314001038 (vessel) [IRAN-EO13902] (Linked To: EXAMPLE SHIPPING)."', '36502,"SILENT RUNNER","vessel","RUSSIA-EO14024",-0- ,-0- ,"Chemical/Products Tanker",-0- ,-0- ,"Gabon",-0- ,"IMO 9300001; MMSI 538000007."');
      if (n > 0) rows.push('99001,"LATE ARRIVAL","vessel","RUSSIA-EO14024",-0- ,-0- ,"Crude Oil Tanker",-0- ,-0- ,"Panama",-0- ,"IMO 9400002; MMSI 352000111."', '99002,"NEW HOLDINGS LTD",-0- ,"RUSSIA-EO14024",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ');
      return json(rows.join("\r\n") + "\r\n"); }
    if (url.includes("api.census.gov/data/timeseries/intltrade/") && url.includes("/hs?")) { // trade by country: a header row, then a row per country and per group of countries
      const u = new URL(url), month = u.searchParams.get("time"), fields = u.searchParams.get("get").split(","), imports = url.includes("/imports/"), y = month.startsWith("2026") ? 1 : 0.9; if (month > "2026-09") return json("", 204);
      const list = [["2010", "MEXICO", 45e9, 28e9], ["5700", "CHINA", 30e9, 11e9], ["1220", "CANADA", 35e9, 30e9], ["5800", "KOREA, SOUTH", 11e9, 6e9], ["7480", "COTE D'IVOIRE", 1e8, 5e7], ["0003", "EUROPEAN UNION", 50e9, 30e9], ["-", "TOTAL FOR ALL COUNTRIES", 300e9, 180e9]];
      for (let i = 0; i < 110; i++) list.push([String(3000 + i), "TESTLAND " + i, 1e6 + i, 5e5 + i]);
      return json([[...fields, "time"], ...list.map((c) => [...fields.map((f) => (f === "CTY_CODE" ? c[0] : f === "CTY_NAME" ? c[1] : String(Math.round((imports ? c[2] : c[3]) * y)))), month])]); }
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
    if (url.includes("api.stlouisfed.org")) { const id = new URL(url).searchParams.get("series_id"), o = (date, value) => ({ date, value: String(value) });
      return json({ observations: id === "WALCL" ? [o("2026-11-25", 6612000), o("2026-11-18", 6600000)] : id === "TSIFRGHT" ? [o("2026-09-01", 138.2), o("2026-08-01", 137.5)] : id === "RAILFRTCARLOADSD11" ? [o("2026-09-01", 1010000), o("2026-08-01", 1000000)] : id === "RAILFRTINTERMODALD11" ? [o("2026-09-01", 1150000), o("2026-08-01", 1165000)] : id === "TRUCKD11" ? [o("2025-01-01", 115.1), o("2024-12-01", 114.9)] : [{ date: "2026-11-27", value: "." }, { date: "2026-11-20", value: "121.84" }, { date: "2026-11-19", value: "121.5" }] }); }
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
        { seriesID: "CES0500000003", data: [] }, { seriesID: "JTS000000000000000JOL", data: [m(2026, 9, 7200), m(2026, 8, 7350)] }, { seriesID: "JTS000000000000000LDL", data: [m(2026, 9, 1650), m(2026, 8, 1600)] },
        ...b.seriesid.filter((id) => /^JTS000000(?!00)\d\d0000000(JOL|LDL)$/.test(id)).map((id) => ({ seriesID: id, data: id.startsWith("JTS00000048") ? [m(2026, 9, id.endsWith("JOL") ? 610 : 140), m(2026, 8, id.endsWith("JOL") ? 600 : 150)] : [] }))] } }); }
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

