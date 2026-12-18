# Karasu

A market-intelligence terminal by BlackCrown. One map of real-world data points (ships, ports, feedyards, contract awards), each tied to the stocks and futures it bears on, with a read and a way to check it.

Karasu is a research tool. Nothing in it is investment advice.

## What is here

| Path | What it is |
|---|---|
| `web/` | The public site, built from `site-src/`: front page, login, sign-up, contact, account, terms, privacy, disclosure. |
| `web/app/` | The terminal: map, tickers, desks, sources. Only signed-in accounts can load it. |
| `web/app/v3.css`, `web/app/v3.js` | The current look and layouts: the map control bar, the phone tabs, the ticker screener, the desk briefing, the sources pipeline and the status-bar notes. |
| `site-src/stone.js` | The BlackCrown stone backdrop (black marble, gold inlay, slow ink). `npm run site` copies it to `web/` and `web/app/`. |
| `web/app/data.js` | Data points, ties, tickers, desks and sources. Entered by hand until collectors replace it. |
| `web/app/apis.json` | The record of every outside service Karasu needs. Single source of truth. |
| `web/app/companies.json` | Listed companies. A stand-in built from public lists. `npm run companies` builds the real list from SEC EDGAR into `data/companies.json`, which the server serves in its place. |
| `server/feeds.mjs` | Live feeds: CFTC positioning, USAspending contract dollars, EIA petroleum and gas, FRED rates. Each runs on a timer and keeps its last good readings in `data/feeds.json`. |
| `server/listings.mjs` | Companies listed outside the US, from OpenFIGI (free; `LISTINGS_API_KEY` optional, it only speeds a run up). Every listed common stock in 19 markets, refreshed weekly into `data/listings.json` and shown in each country's panel. |
| `server/stocks.mjs`, `web/app/stocks.js` | Stock prices from Financial Modeling Prep, the same paid account Korvus uses (`PRICES_API_KEY` takes the value of Korvus's `FMP_KEY`). The page asks `/api/stocks` for the tickers it shows: the price block on a company page and the price beside each tied ticker. Each price is kept a minute while the market is open. |
| `server/flights.mjs`, `web/app/flights.js` | Cargo flights on the map from adsb.lol, free with no key (`ADSB_LOL_KEY` is optional and only refreshes them more often; `FLIGHTS=off` turns the layer off). The server asks for seven freighter types in turn within adsb.lol's daily limit and keeps planes flown by dedicated cargo airlines. The page asks `/api/flights` once a minute and moves each plane along its last speed and heading between answers, marked as estimated. Data under the ODbL, credited on the map and each card. |
| `server/sites.mjs`, `web/app/companies.js` | Company headquarters on the map. The server matches each company's SEC business address city to `server/geo/places.json` (GeoNames cities, CC BY 4.0, credited on the map) and serves `/app/sites.json`; a pin marks the city's centre, and unmatched companies are left off. `node scripts/build-hq.mjs` rebuilds the city list and the bundled `web/app/sites.json` (needs `npm install --no-save all-the-cities@3.1.0`). |
| `web/app/mapfocus.js`, `web/app/v5.css` | Map-first layout on a computer: one-line pulse strip, the live feed folded to its newest line, the layer list and details panel folding to the map's edges, and Full map (the F key). Choices are kept in the browser. Phones get a taller map. |
| `server/vessels.mjs` | Ship registry records from VesselFinder (`VESSEL_API_KEY`): owner, manager, builder, design draught, deadweight and capacity, by IMO number. Paid members only, as VesselFinder's terms allow it for customers but not the public. A ship is looked up only when a paid member presses Look up registry on its card (`/api/ships/:id/registry?look=1`); answers are kept in `data/vessels.json` for 120 days, the IMO check digit is checked before spending, and `VESSEL_PER_DAY` (default 50) caps new lookups a day. The card estimates whether a ship is loaded from its draught against its design draught. |
| `web/app/basemap.js` | The street map under the terminal: OpenFreeMap vector tiles (free, no key) drawn with MapLibre GL, with rivers, streams and canals down to street level. It takes the mouse, wheel and touch itself and the terminal follows it each frame. It also draws the shipping lanes. |
| `web/app/water.json`, `land10.json` | Rivers, lakes and the 1:10m coastline from Natural Earth, for the outline map the terminal falls back to without WebGL or tiles, and for telling sea from land under a ship. `scripts/build-geo.mjs` rebuilds them. |
| `site-src/` | Source for the public pages. Edit here, then `npm run site`. |
| `server/` | Node server: accounts, the login gate, plan-aware data, the live ship feed, and the owner's admin routes (`server/admin.mjs`). |
| `collectors/` | Scripts that pull from outside sources. |
| `docs/APIS.md` | The API record as a readable table. Generated: `npm run apis`. |
| `deploy/` | systemd unit, nginx site and setup steps for the BlackCrown EC2 box. |
| `preview/site.html` | The public pages in one file, for review without a server. |
| `test/` | Server tests. `npm test`. |

## Run it

```
npm install
cp .env.example .env     # fill in keys as they arrive
npm start                # http://127.0.0.1:3010
```

With no keys the site still runs. The ship layer stays empty until `AISSTREAM_API_KEY` is set: the served site never shows a simulated ship.

To see the live ship layer without a key:

```
npm run mock
AISSTREAM_API_KEY=dev AISSTREAM_URL=ws://127.0.0.1:8790 npm start
```

## Accounts and plans

- Sign-up needs an email and a password of 10 or more characters. Passwords are stored as salted scrypt hashes. Sessions are an HttpOnly cookie that lasts 30 days.
- `/app/` and `/account` redirect to `/login` without a session. Every `/api` data route answers 401.
- Accounts start on the free plan. A free account is sent the facts only: the server removes the reads, checks and ties from `data.js` before sending it. A paid account gets everything.
- Billing is not automated yet. Switch an account from the admin page, or by hand: `ADMIN_TOKEN=... node scripts/set-plan.mjs someone@example.com paid`
- `/admin` is the owner's page: accounts and plans, who is active, what people watch, contact messages, and the state of every key and feed. It signs in with `ADMIN_TOKEN` (16 characters or more), which the server swaps for a 12-hour HttpOnly cookie scoped to `/api/admin`. Sign-in attempts are rate limited, and the page is off entirely when no token is set.
- Prices and checkout links come from `.env` (`PRICE_MONTHLY`, `CHECKOUT_LINK_MONTHLY` and the yearly pair). Until they are set, the site says pricing is being set.
- Accounts live in `data/store.json` and contact messages in `data/contact.jsonl`. Back both up. Neither is in git.
- Not built yet: email verification, password reset by email, Stripe webhooks. Each is on the API record.

## Live ships

`server/ais.mjs` holds one connection to aisstream.io and keeps every ship's latest position, identity, speed, course, draught and destination in memory (`server/fleet.mjs`). The page asks `/api/ships?bbox=west,south,east,north` for the ships in view and `/api/ships/near` for a count around a data point. The key never reaches the browser, which aisstream requires.

Known limits: positions come from shore stations, so mid-ocean coverage has gaps. Ship state lives in memory and starts empty after a restart. AIS does not carry a ship's design draught, so telling a loaded tanker from an empty one needs a ship registry (see the API record).

## Billing

`server/billing.mjs` takes payment through Stripe. No card detail reaches this server.

- **Upgrade:** the account page asks `POST /api/billing/checkout` for a Stripe Checkout page and sends the customer there.
- **Paid or free:** only Stripe's webhook changes a plan. `POST /api/stripe/webhook` checks Stripe's signature on the exact bytes, ignores an event it has seen, and ignores an older event that arrives late. A failed card keeps access while Stripe retries. An owner account stays paid whatever happens.
- **Cancel or change card:** `POST /api/billing/portal` opens Stripe's own billing portal.

Decided Nov 30th, 2026: $29.99 a month or $299 a year, a full refund within 14 days of the first payment.

```
# Stripe, Developers, API keys
STRIPE_SECRET_KEY=
# the signing secret of the webhook endpoint
STRIPE_WEBHOOK_SECRET=
# the price ids (price_...) of the $29.99 monthly and $299 yearly prices
STRIPE_PRICE_MONTHLY=
STRIPE_PRICE_YEARLY=
# the words the site shows
PRICE_MONTHLY=$29.99 a month
PRICE_YEARLY=$299
PUBLIC_URL=https://karasu.blackcrownvxj.com
```

Keep comments on their own lines in `.env`: systemd reads everything after the `=` as the value.

The webhook endpoint in Stripe points at `https://karasu.blackcrownvxj.com/api/stripe/webhook` and sends five events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`. Without the Stripe settings the paid plan stays closed and the owner switches plans on the admin page.

## Mail

`server/mail.mjs` sends two kinds of message over SMTP through Amazon SES, the same way Crown sends:

- **Confirm your email:** sent at sign-up. The account works at once; the link only confirms the address. The account page shows whether it is confirmed and can send the link again.
- **Reset your password:** `/forgot` asks for an email and answers the same whether or not it has an account. The link works for one hour and once, and using it signs every device out.

Only a hash of each link's token is stored.

```
SMTP_HOST=email-smtp.us-east-2.amazonaws.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
MAIL_FROM=no-reply@blackcrownvxj.com
```

`MAIL_FROM` must be on a domain SES has verified. The mail library is a new dependency, so run `npm ci --omit=dev` once on the server after pulling. Without the settings the server runs as before and the forgot page tells people to write in.

## The reader

`server/reader.mjs` has Crown, BlackCrown's own model, write each desk's read from the figures the feeds hold, and then approve it. Nobody has to press anything. Code never edits a read. It only decides whether one may be shown:

1. Every number in the draft must be in the figures it was given, exactly as published.
2. It may not tell anyone what to do with their money, and it may not name another firm's product.
3. Crown has to approve it in a second pass, with the figures in front of it.

A draft that fails is asked for once more with the reason. If that fails too, nothing is published and the last approved read stays, with its own time. A read older than seven days is no longer shown. Paid accounts see the read with the time it was written and the figures it was written from. Free accounts see the lock.

Crown's room engine is private to Crown's own box, so Karasu asks through one keyed door on Crown's server (`POST /api/feed/read` in Vxmpira/Crown), which hands the question to one room and returns its answer. Two lines in `.env` turn the reader on:

```
CROWN_URL=https://blackcrown-intelligence.com
CROWN_KEY=        # a shared key: openssl rand -hex 24. The same value is KARASU_READER_KEY in Crown's crown.env
```

Crown picks the room that writes (`KARASU_READER_ROOM` on its box, default `deep-logic`).

`READER_HOURS` (default 6) is the shortest gap between two reads of one desk. A desk is written when its figures change, and once a day otherwise. A price tick alone is not a reason to write. A desk needs two live figures before it is written at all. The admin page shows each desk's published read and why a draft was turned down, with Write now and Pull.

## Status

- Built and tested (21 server tests, plus a browser walk-through of every page): accounts, the login gate, free and paid data, the ship connector and API against a stand-in feed.
- Built, not yet run against the live service: `collectors/sec-companies.mjs`, and the ship connector against the real aisstream feed.
- Entered by hand: everything in `web/app/data.js`.
- Stand-in: `web/app/companies.json`, from third-party public lists. The SEC build in `data/companies.json` replaces it on the server.
- Drafts that need a lawyer: the terms, privacy policy and disclosure. Placeholders in square brackets must be filled in.

## Rules for the product

- Dates read like "Nov 10th".
- No em dashes in copy.
- Reads are research, never buy or sell calls.
