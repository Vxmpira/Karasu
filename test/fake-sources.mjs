// Stand-ins for the outside services, answering in each one's real shape. Used by the tests and by manual checks.
export const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) });
export const NOW = () => new Date("2026-11-29T09:00:00Z");
export function fake(calls = []) {
  let tapeCalls = 0; // the live board moves a tick on every call, so a page can be seen updating
  return async (url, opts = {}) => {
    calls.push(url);
    if (url.includes("publicreporting.cftc.gov")) return json([
      { cftc_contract_market_code: "067651", market_and_exchange_names: "WTI-PHYSICAL - NEW YORK MERCANTILE EXCHANGE", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "250000", m_money_positions_short_all: "70000", open_interest_all: "1900000", prod_merc_positions_long: "300000", prod_merc_positions_short: "760000", swap_positions_long_all: "500000", swap__positions_short_all: "220000", other_rept_positions_long: "120000", other_rept_positions_short: "90000" },
      { cftc_contract_market_code: "054642", market_and_exchange_names: "BUTTER (CASH SETTLED) - CHICAGO MERCANTILE EXCHANGE", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "5", m_money_positions_short_all: "9", open_interest_all: "100" },
      { cftc_contract_market_code: "067651", report_date_as_yyyy_mm_dd: "2026-11-17T00:00:00.000", m_money_positions_long_all: "240000", m_money_positions_short_all: "72000", open_interest_all: "1880000", prod_merc_positions_long: "310000", prod_merc_positions_short: "750000", swap_positions_long_all: "495000", swap__positions_short_all: "225000" },
      { cftc_contract_market_code: "057642", report_date_as_yyyy_mm_dd: "2026-11-24T00:00:00.000", m_money_positions_long_all: "90000", m_money_positions_short_all: "110000", open_interest_all: "350000" }]);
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
    if (url.includes("api.bls.gov")) { const b = JSON.parse(opts.body), m = (year, mo, value) => ({ year: String(year), period: "M" + String(mo).padStart(2, "0"), periodName: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][mo - 1], value: String(value) });
      return json({ status: "REQUEST_SUCCEEDED", registered: Boolean(b.registrationkey), version: url.includes("/v2/") ? 2 : 1, Results: { series: [
        { seriesID: "LNS14000000", data: [m(2026, 10, 4.4), m(2026, 9, 4.3), { year: "2026", period: "M13", periodName: "Annual", value: "4.2" }] },
        { seriesID: "CES0000000001", data: [m(2026, 10, 160119), m(2026, 9, 160000), m(2026, 8, 160050)] },
        { seriesID: "CUUR0000SA0", data: [m(2026, 10, 334.2), m(2026, 9, 333.9), m(2025, 10, "-"), m(2025, 9, 324.8)] },
        { seriesID: "CUUR0000SA0L1E", data: [m(2026, 10, 340.0), m(2026, 9, 339.0), m(2025, 10, 330.1), m(2025, 9, 329.5)] },
        { seriesID: "CES0500000003", data: [] }] } }); }
    if (url.includes("quickstats.nass.usda.gov")) { const r = (short_desc, year, ref, Value, extra = {}) => ({ short_desc, year, reference_period_desc: ref, Value, domaincat_desc: "FEEDLOT CAPACITY: (1,000 OR MORE HEAD)", ...extra });
      if (url.includes("agg_level_desc=STATE")) return url.includes("state_alpha=NE&state_alpha=KS&state_alpha=TX") ? json({ data: [r("CATTLE, ON FEED - INVENTORY", 2026, "FIRST OF NOV", "2,570,000", { state_alpha: "NE" }), r("CATTLE, ON FEED - INVENTORY", 2025, "FIRST OF NOV", "2,640,000", { state_alpha: "NE" }), r("CATTLE, ON FEED - INVENTORY", 2026, "FIRST OF NOV", "2,700,000", { state_alpha: "TX" })] }) : json({}, 400);
      return json({ data: [r("CATTLE, ON FEED - INVENTORY", 2026, "FIRST OF NOV", "11,590,000"), r("CATTLE, ON FEED - INVENTORY", 2025, "FIRST OF NOV", "11,706,000"), r("CATTLE, ON FEED - INVENTORY", 2026, "FIRST OF JAN", "14,000,000", { domaincat_desc: "NOT SPECIFIED" }), r("CATTLE, ON FEED - INVENTORY", 2026, "YEAR", "1"), r("CATTLE, ON FEED - PLACEMENTS, MEASURED IN HEAD", 2026, "OCT", "1,950,000"), r("CATTLE, ON FEED - PLACEMENTS, MEASURED IN HEAD", 2025, "OCT", "2,040,000"), r("CATTLE, ON FEED - SALES FOR SLAUGHTER, MEASURED IN HEAD", 2026, "OCT", " (D)")] }); }
    if (url.includes("korvus.test/api/feed/tape") || url.includes("korvus.test//api/feed/tape")) {
      if ((opts.headers || {})["X-Karasu-Key"] !== "karasu-shared-key-000") return json({ error: "forbidden" }, 403);
      // closed: the weekend. fresh: just restarted, no delayed tape yet. empty: nothing on the board at all.
      // old: a Korvus from before it sent each contract's last trade time and the energy and livestock contracts.
      const closed = url.includes("closed"), fresh = url.includes("fresh"), empty = url.includes("empty"), old = url.includes("old"), step = tapeCalls++ * 0.25, now = 1795875305.2;
      const at = (secsAgo) => (old ? {} : { ts: now - (closed ? 151200 : secsAgo) });
      const live = empty ? {} : { MES: { price: 6891 + step, chg_pct: 0.4284, high: 6901.5, low: 6850, open: 6861, prev_close: 6861.6, ...at(0.8) }, MNQ: { price: 25110.5 + step, chg_pct: -0.2, high: 25200, low: 25040.25, open: 25150, prev_close: 25160.75, ...at(0.8) }, CL: { price: 61.31, chg_pct: -1.0, high: 62.4, low: 60.9, open: 61.9, prev_close: 61.93, ...at(30) }, "6E": { price: 1.08461, chg_pct: 0 }, GC: { price: null },
        ...(old ? {} : { BZ: { price: 65.02, chg_pct: -0.8, high: 65.9, low: 64.7, ...at(400) }, NG: { price: 4.523, chg_pct: 1.21, high: 4.6, low: 4.41, ...at(2) }, LE: { price: 228.45, chg_pct: 0.3, high: 229.1, low: 227.6, ...at(68700) } }) };
      const delayed = fresh || empty ? {} : { MES: { price: 6885, chg_pct: 0.341, high: 6901.5, low: 6850, open: 6861, prev_close: 6861.6, delayed_asof: 1795874400 }, CL: { price: 61.18, chg_pct: -1.204, high: 62.4, low: 60.9, open: 61.9, prev_close: 61.93, delayed_asof: 1795874400 }, MNQ: { price: 25100 }, ...(old ? {} : { NG: { price: 4.49, chg_pct: 0.47, high: 4.6, low: 4.41, delayed_asof: 1795874400 } }) };
      return json({ live, delayed, meta: { provider: "databento", delay_min: 15, server_ts: now, futures_session: closed ? "closed" : "rth", bar_age_s: closed ? 151200 : 0.8, holiday: null } });
    }
    if (url.includes("korvus.test")) return json(url.includes("live=1") ? { quotes: { CL: { price: 61.2, chg_pct: 0.5, delayed_asof: 1795874400 } }, meta: { tier: "pro", delayed: false, delay_min: 0 } } : { quotes: { MES: { price: 6890.25, chg_pct: 0.4172, high: 6901.5, low: 6850, open: 6861, prev_close: 6861.6, delayed_asof: 1795874400 }, CL: { price: 61.18, chg_pct: -1.204, high: 62.4, low: 60.9, open: 61.9, prev_close: 61.93, delayed_asof: 1795874400 }, "6E": { price: 1.08455, chg_pct: 0, delayed_asof: 1795874400 }, GC: { price: null } }, meta: { tier: "free", delayed: true, delay_min: 15, provider: "databento-delayed" } });
    return json({}, 404);
  };
}

