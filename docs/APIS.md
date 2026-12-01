# Karasu API record

Every outside service the terminal needs. This file is generated from `web/app/apis.json`: edit that file, then run `npm run apis`.

Keys go in `.env` on the server under the setting names below. They never go in the repo or in the page.

Key requirements are as each provider documents them to the best of our knowledge. Lines with a date under Checked were confirmed against the provider documentation on that date. The rest get confirmed when their feed is built.

Totals: 46 services. 24 need no key, 15 need a free key, 7 need a decision.

## Free key needed

Sign up once for each. No cost.

| Service | What it feeds | Layers | Setting name | Status | Checked | Notes |
|---|---|---|---|---|---|---|
| aisstream.io | Live ship positions, identity, speed, course, draught, destination | Ships, Energy, Goods | `AISSTREAM_API_KEY` | Built, waiting for its key | Nov 29th, 2026 | Live on the server since Nov 29th, 2026. Server-side only. 3 connections per account. No uptime guarantee. [Get the key](https://aisstream.io/apikeys) |
| USDA NASS Quick Stats | Cattle, hogs, poultry, dairy and crops by state | Livestock, Crops, States | `NASS_API_KEY` | Built, waiting for its key |  | Feed built: cattle on feed, placed and sold, with Texas, Nebraska and Kansas. Its item names could not be confirmed without a key, so the first run is the test. Waits for its key. [Get the key](https://quickstats.nass.usda.gov/api) |
| FRED (St. Louis Fed) | The broad US dollar index | Macro, States | `FRED_API_KEY` | Built, waiting for its key | Nov 29th, 2026 | Feed live on the server since Nov 29th, 2026, for the dollar index only: rates, jobs and prices come from the New York Fed, Treasury and BLS feeds. The API terms require a notice, which shows beside the figure. FRED describes its data as for non-commercial, educational and personal use, with added restrictions on commercial use: one for the lawyer. [Get the key](https://fredaccount.stlouisfed.org/apikeys) |
| US Energy Information Administration | Oil and gas inventories, refinery runs, output and prices by state | Energy, States | `EIA_API_KEY` | Built, waiting for its key | Nov 29th, 2026 | Feed live on the server since Nov 29th, 2026: crude, Cushing and gasoline stocks, refinery runs, crude output, gas storage, with a year of weeks each, and a year of daily spot prices for Brent, WTI and Henry Hub. It feeds the Energy desk's chart and the Cushing and Henry Hub points on the map. [Get the key](https://www.eia.gov/opendata/register.php) |
| Bureau of Economic Analysis | GDP and personal income by state and industry | States | `BEA_API_KEY` | To build |  | [Get the key](https://apps.bea.gov/API/signup/) |
| Bureau of Labor Statistics | Jobs, unemployment, inflation and wages, national now and by state later | Macro, States | `BLS_API_KEY` | Built, waiting for its key | Nov 29th, 2026 | Feed live on the server since Nov 29th, 2026: unemployment, jobs added, inflation, core inflation and hourly pay, and the unemployment rate of every state for the state panels. Works with no key at 25 requests a day, and the feed uses 8. The key raises the limit to 500 and must be renewed once a year. [Get the key](https://data.bls.gov/registrationEngine/) |
| US Census Bureau | Population, income, building permits, and trade by port and product | States, Goods | `CENSUS_API_KEY` | To build |  | [Get the key](https://api.census.gov/data/key_signup.html) |
| UN Comtrade | Imports and exports by product between any two countries | Countries, Goods | `COMTRADE_API_KEY` | To build |  | Free tier has daily limits. |
| OpenFIGI | Matches a ticker on any exchange to one company identity | Tickers | `OPENFIGI_API_KEY` | To build |  |  |
| NASA FIRMS | Satellite wildfire detections worldwide | All layers | `FIRMS_MAP_KEY` | To build |  | [Get the key](https://firms.modaps.eosdis.nasa.gov/api/map_key/) |
| openFDA | Drug and device approvals and recalls by company | Health | `OPENFDA_API_KEY` | To build |  | Works without a key at lower limits. [Get the key](https://open.fda.gov/apis/authentication/) |
| USPTO PatentsView | Patents filed and granted by company | Tickers | `PATENTSVIEW_API_KEY` | To build | Nov 24th, 2026 | Key required on every request. New key requests may be paused at the moment, so confirm before counting on it. |
| USDA Foreign Agricultural Service | Weekly export sales and world crop and meat supply | Livestock, Crops | `FAS_API_KEY` | To build |  |  |
| SAM.gov | Federal contract opportunities before they are awarded | Contracts | `SAM_API_KEY` | To build | Nov 24th, 2026 | Free personal key, but only 10 requests a day without a role in SAM. The nightly public extract needs no key and suits a daily pull better. |
| Stripe | Takes payment and tells the server when someone subscribes or cancels | Billing | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_YEARLY` | Built, waiting for its key | Nov 30th, 2026 | Built Nov 30th, 2026. Stripe Checkout sells the subscription, Stripe's billing portal lets a customer cancel or change a card, and the webhook at /api/stripe/webhook is the only thing that moves an account between free and paid. No card detail reaches the server. The two price ids come from the product you make in Stripe ($29.99 a month, $299 a year). Stripe keeps a fee from each payment. Not yet run against the real Stripe. [Get the key](https://dashboard.stripe.com/apikeys) |

## No key needed

Public data. These can be built without anything from the owner.

| Service | What it feeds | Layers | Setting name | Status | Checked | Notes |
|---|---|---|---|---|---|---|
| SEC EDGAR | Every US-listed company with its state, and its filings: material events, reports and insider trades | Tickers, States | `SEC_USER_AGENT` | Built | Nov 29th, 2026 | No key. Requires a contact email in the request header. 10 requests a second. The company list ran on the server on Nov 29th, 2026: 7,840 companies. Filings are fetched when a ticker page opens and kept half an hour: material events, annual and quarterly reports, and insider trades read from each Form 4. Fund holdings are not built yet. |
| USAspending.gov | Federal contract awards by company, agency, state and county | Contracts, States |  | Built | Nov 29th, 2026 | Feed live on the server since Nov 29th, 2026: contract dollars by company, last 12 months, daily, and contract dollars by state for the state panels. Defense awards arrive about 90 days late. |
| CFTC Commitments of Traders | Who is long and short each US futures contract | Energy, Livestock, Metals, Crops |  | Built | Nov 29th, 2026 | Feed live on the server since Nov 29th, 2026: managed money net position in WTI, natural gas, live cattle, feeder cattle, lean hogs, gold, silver, copper, corn, soybeans and wheat, a year of weeks for each, and the week's positions by trader group. Checked every 6 hours; the report is weekly. |
| Federal Reserve Bank of New York | The effective fed funds rate and SOFR, daily | Macro |  | Built | Nov 29th, 2026 | Feed live on the server since Nov 29th, 2026: fed funds and SOFR with the target range. Every 6 hours. |
| US Treasury | The daily Treasury yield curve and the federal debt | Macro |  | Built | Nov 29th, 2026 | Feed built: 3-month, 2, 10 and 30 year yields, the 10 minus 2 spread, and total public debt. Runs every 6 hours. |
| Korvus futures feed | Index, energy, livestock, metal, crop, rate and euro futures: live for paid accounts, 15 minutes delayed for free ones | Macro, Energy, Livestock, Metals, Crops | `KORVUS_URL`, `KORVUS_KEY` | Built | Nov 29th, 2026 | Korvus carries a live CME feed through Databento: its own eight contracts plus the ones in DATABENTO_EXTRA_ROOTS on the Korvus box, which it streams for Karasu on a separate session. Karasu shows natural gas, Brent, cattle and hogs, and also silver, copper, corn, soybeans and wheat once SI,HG,ZC,ZS,ZW are added to that setting. With KORVUS_KEY set, Karasu asks Korvus's keyed route every 3 seconds and sends paid accounts the live board and free accounts the delayed one. KORVUS_KEY must match KARASU_FEED_KEY in Korvus's .env. A price says Live only while that contract is trading. Prices are never written to disk. The owner confirmed on Nov 29th, 2026 that he holds the licenses to redistribute these prices. |
| Crown (BlackCrown Intelligence) | Writes each desk's read from its live figures, then approves it | Every desk | `CROWN_URL`, `CROWN_KEY` | Built | Nov 30th, 2026 | The reader. Crown's room engine is private to Crown's box, so Karasu asks through the keyed door on Crown's server, POST /api/feed/read. CROWN_URL is https://blackcrown-intelligence.com. CROWN_KEY is a shared key you make up (openssl rand -hex 24): it must equal KARASU_READER_KEY in Crown's crown.env. Crown picks the room that writes (KARASU_READER_ROOM there, default deep-logic). A read is shown only if every number in it is in the desk's figures, it gives no advice, and Crown approves it on a second pass. READER_HOURS sets the shortest gap between two reads of one desk (default 6). |
| ICE Futures Europe reports | Brent positioning by trader group | Energy |  | To build |  | Weekly files, no API. Parsed from the published reports. |
| Port authority releases | Monthly container counts at Los Angeles, Long Beach, New York, Savannah, Houston and others | Goods |  | To build |  | No API. Each port publishes its own page or file. |
| Railroad weekly traffic reports | Rail carloads and intermodal units | Goods |  | To build |  | No API. Parsed from the weekly release. |
| World Bank Indicators | GDP, growth, inflation, unemployment, population and trade for every country | Countries |  | Built | Nov 30th, 2026 | Feed built: six yearly figures per country, shown on each country's panel on the map, and two world figures on the Macro desk. No key. Asked once a day. Written from the published format and not yet run from the server. |
| IMF Data | Country forecasts, reserves, balance of payments | Countries |  | To build |  |  |
| Eurostat | European economy, trade and energy statistics | Countries |  | To build |  |  |
| Wikidata | Companies listed on exchanges outside the US, with country and exchange | Countries, Tickers |  | To build |  | Free but patchy. Good enough to start, not complete. |
| GLEIF legal entity records | Legal name, country and parent company for firms worldwide | Tickers, Countries |  | To build |  |  |
| USGS Earthquakes | Earthquakes near mines, plants and ports | All layers |  | To build |  |  |
| National Weather Service | Storms, freezes and floods over US crops, ports and plants | All layers |  | To build |  | No key. Requires a contact in the request header. |
| GDELT | World news events pinned to places: strikes, protests, conflicts, policy moves | All layers |  | To build |  |  |
| Treasury sanctions lists | Sanctioned people, companies and ships | All layers, Ships |  | To build |  |  |
| UK Contracts Finder | UK government contract awards | Contracts |  | To build |  |  |
| EU Tenders Electronic Daily | European Union and member state contract awards | Contracts |  | To build | Nov 24th, 2026 | Searching published notices needs no key or account. |
| Amazon SES | The emails that confirm an address and reset a password | Accounts | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Built | Dec 1st, 2026 | Built Dec 1st, 2026. Sent over SMTP through Amazon SES, the same way Crown sends, so the four SMTP values can be copied from Crown's crown.env. MAIL_FROM must be an address on a domain SES has verified. Until these are set, sign-up works without a confirmation email and the forgot-password page tells people to write in. Needs npm ci once on the server for the mail library. Not yet run against the real SES. |
| Admin token | Signs the owner in to the admin page | Accounts | `ADMIN_TOKEN` | Built |  | Not an outside service. A long random value you make up and keep private. |
| Owner accounts | Keeps the owner's own account on the paid plan | Accounts | `OWNER_EMAILS` | Built | Nov 29th, 2026 | Not an outside service. One or more emails, separated by commas. It grants the paid plan only, never the admin page. |

## Decision needed

Paid, or a vendor still to choose.

| Service | What it feeds | Layers | Setting name | Status | Checked | Notes |
|---|---|---|---|---|---|---|
| OpenSky Network | Live aircraft positions, for cargo flights | Goods | `OPENSKY_CLIENT_ID`, `OPENSKY_CLIENT_SECRET` | Decision needed | Nov 24th, 2026 | Free access is licensed for research and internal testing only. Showing it in a paid product needs a commercial license from OpenSky. |
| Delayed market prices | Stock and futures prices, delayed or end of day | All layers | `PRICES_API_KEY` | Decision needed |  | Futures come from Korvus: live for paid accounts, delayed for free ones, for thirteen contracts across the Macro, Energy and Livestock desks. Stock prices still need a vendor: Korvus gets its stock quotes from a free tier that is rate limited and should not carry a second product. |
| Ship registry details | Each ship's design draught, deadweight and owner | Ships, Energy | `VESSEL_API_KEY` | Decision needed |  | This is what tells a loaded tanker from an empty one. Usually paid. Vendor to choose. |
| Exchange listings outside the US | Complete company lists for London, Tokyo, Hong Kong and other exchanges | Countries, Tickers | `LISTINGS_API_KEY` | Decision needed |  | Wikidata and OpenFIGI cover part of this for free. A paid vendor makes it complete. |
| Ocean bills of lading | Which company imported what, from which supplier, on which ship | Goods, Tickers |  | Decision needed |  | Public record. Route to choose: the dataset on AWS Marketplace under the existing AWS account, or a records request to US Customs. |
| Satellite ship tracking | Ship positions in mid-ocean, beyond the reach of shore stations | Ships |  | Decision needed |  | Paid. Only needed if the gaps in the free feed matter. |
| Paid plan prices and checkout links | The prices shown on the site and where the upgrade buttons send people | Billing | `PRICE_MONTHLY`, `PRICE_YEARLY`, `CHECKOUT_LINK_MONTHLY`, `CHECKOUT_LINK_YEARLY` | Decision needed |  | Decided Nov 30th, 2026: $29.99 a month or $299 a year, with a full refund within 14 days of the first payment. PRICE_MONTHLY and PRICE_YEARLY are the words the site shows, for example PRICE_MONTHLY=$29.99 a month and PRICE_YEARLY=$299. The checkout links are only for selling without the Stripe settings above: leave them empty once Stripe is set. |
