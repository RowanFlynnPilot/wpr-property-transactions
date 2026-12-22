# CLAUDE.md — wpr-property-transactions

Project context and working agreement for Claude Code. Read this first.

## What this is

A Wausau Pilot & Review (WPR) civic-data tool that publishes recent **real estate
transactions** for the **WPR 6-county core — Marathon, Lincoln, Langlade, Taylor,
Shawano, and Portage, WI** (the wpr-trails coverage area). Coverage is parameterized
by county (`scraper/config.py`), so adding/removing a county is config, not new code.

It is the refined successor to the plain-text "property transactions" column some
local papers run (e.g. Daily Press / Delta County MI): instead of a flat narrative of
deed transfers, this tool surfaces **sale prices**, is sortable/filterable by county,
municipality, property use (Overall/Residential/Commercial), price, date, and week, and
is chart- and map-led, with a 12-month median trend, KPI hero, biggest-deals spotlight,
and a sponsor banner/share image.

## The data source — and why

**Wisconsin DOR Real Estate Transfer Return (RETR) data.** Every conveyance in
Wisconsin legally requires an e-filed Real Estate Transfer Return at recording. DOR
publishes five years of RETR statewide as public record, searchable by county,
municipality, date recorded, sale price, and property type.

This is the **single correct source**. It is chosen over the alternatives deliberately:

- **vs. Marathon County Register of Deeds (LandShark / TriMin):** rejected. Login-gated,
  per-document fees, terms disallow automated harvesting, and the index carries no sale
  price. DOR RETR is public by statute, price-bearing, and statewide-consistent (so
  "add a county" is a parameter change, not a new scraper).

There are **no fallback sources**. If DOR RETR is unreachable, the run fails loudly.

### Fields available per record

grantor, grantee, municipality, parcel ID, property address, **total value (sale
price)**, conveyance/deed type, property **type** (structure: Land/buildings, Land only,
Condominium), property **use** (DOR class: Single family, Multi-family, Commercial,
Manufacturing, Agricultural, Undeveloped land, …), date recorded.

The Daily Press reference omits price entirely — price is the whole reason WPR's version
is more useful.

**Property use is the key classifier.** RETR covers *all* real estate, so the
biggest "deals" are often commercial/industrial/multi-family (a food plant, warehouses,
apartment portfolios) — accurate sale prices, but not home sales. The DOR `Property Use
Type` field (parsed in `parse.py:_use` -> `property_use`) distinguishes them. Nothing is
excluded; the frontend offers an **Overall / Residential / Commercial** selector
(`frontend/src/lib/use.js`) and labels every record with its precise DOR category.
Grouping (kept in sync between `lib/use.js` and `scraper/history.py`): **Residential =
Single family**; **Commercial = Commercial + Manufacturing + Multi-family** (apartments
are investment property per the editor); other classes appear only under Overall.

## The technical reality (read before touching the scraper)

DOR moved RETR search into **"My Tax Account" (TAP)**, a Fast Enterprises **GenTax**
portal:

- Heavy AJAX framework (`WDC.min.js`, `FWDC.loadManager`). UI is rebuilt client-side from
  a proprietary serialized protocol.
- **No clean REST/JSON endpoint.** `requests`/`curl` cannot retrieve results.
- Cookie-session based, **15-minute session timeout**, JavaScript mandatory.
- Entry point: `https://tap.revenue.wi.gov/mta/?Link=RETRSearch`

Therefore the scraper is **Python + Playwright (headless Chromium)**.

**IP note (REVISED 2026-08-17 — runs have now proven the original assumption wrong):**
TAP served a datacenter IP cleanly during the spike, so this ran on GitHub-hosted
runners for weeks. It then began refusing them in **recurring multi-day clusters**
(2026-07-23..26, 2026-08-13..15): `Page.goto` times out on every attempt, from a first
navigation that never returns, while the same code from a residential IP succeeds in
seconds. Retries cannot beat it — a block outlasts any in-run backoff. **The scrape
therefore runs locally** (see Architecture). Do not "fix" a stalled hosted run by adding
retries or moving crons around; the only cures are a non-blocked IP or waiting it out.

### Confirmed extraction path (spike-verified — see spike/tap_spike.py)

Do NOT scrape the HTML results grid or drill per-row detail pages. The Advanced Search
has a **CSV export** that returns the entire result set in one download:

1. Accept disclaimer: click `#Dc-b`.
2. Advanced mode: click `label.FastComboButtonItem_ADVANCED`.
3. Add Filter → Type = "County and municipality".
4. Add Filter → Type = "Date recorded"; fill the two recorded-date text inputs
   (`MM/DD/YYYY`; GenTax reformats to `DD-Mon-YYYY`).
5. Set primary **County last** (adding a filter re-renders and clears it).
6. Search: click `#Dc-51`.
7. **Select All → Generate Report → CSV Report** → download.

The CSV is **78 columns, one row per return**, and "Select All" spans **all** result
pages. It carries `Recorded Date`, `Document Type`, `Conveyance Type`, `Municipality`,
`Parcel Number`, `Property Type`, `Physical Address`, `Grantor`/`Grantee` name + address,
**`Sale Price`**, `Acres`, financing breakdown, and full `Legal Description`. We project a
lean subset (see scraper/models.py). CSV's one-grantor/one-grantee/one-parcel limit is
accepted; an XML export exists for full party lists, but we use one path — CSV.

### GenTax gotchas the spike surfaced (don't relearn these)

- Dc- control IDs are deterministic across sessions, but value fields are located by
  **content** in `tap.py` so they survive re-renders.
- Use Playwright native `select_option`/`fill`. Raw JS value-setting does **not** commit
  to the framework model → search fails "County Required".
- `page.evaluate` takes ONE arg — pass multiples as a list: `([el, x]) => ...`.
- Generate Report needs a selection first, else "Please select at least one return."
- Find the criterion "Type" dropdown by polling for an unset select that offers
  "Date recorded" as an option; fail loudly if it never paints.
- **Never wait on `networkidle`.** GenTax's `FWDC.loadManager` polls continuously, so the
  page rarely reaches network-idle and `goto`/`wait_for_load_state("networkidle")` time out
  intermittently (it bit the first 30-day runner run). Use `wait_until="domcontentloaded"`
  plus an explicit `wait_for_selector` on the control each step needs.

## Architecture (the one pipeline)

```
Playwright scraper  ->  LOCAL weekly run (Task Scheduler)  ->  data/transactions.json (static)
        ->  React/Vite frontend  ->  GitHub Pages  ->  WordPress iframe
```

Matches the established WPR widget pipeline. No server, no database. The committed
`data/transactions.json` is the single source of truth the frontend reads.

**The scrape does NOT run in CI.** DOR TAP refuses GitHub's hosted runners for days at
a time — every navigation times out — in recurring multi-day clusters (2026-07-23..26,
2026-08-13..15), and a cluster swallows a whole week of scheduled runs while the
published feed silently goes stale. It answers a residential IP reliably, so
`scripts/refresh.ps1` runs the scrape + history from a local machine (Windows Task
Scheduler, Sunday 06:00), commits, and pushes; the push triggers the Pages deploy.
`scrape.yml`/`history.yml` are kept for **manual dispatch only** — no cron — and are
**disabled in GitHub** (enable → run → disable). The fleet-health digest
(`wpr-ai-digest`) flags any *active* workflow whose latest run failed, however old,
so their last failures read as a live outage for weeks. **`freshness.yml`** is what
makes the local refresh visible to CI: it fails (daily, and on every data push) once
any `data/*.json` `generated_on` is more than 8 days old. Same lesson applies to any
future automation here: do not put the TAP scrape back on a hosted runner. See
"Refreshing the data" in README.md.

## Editorial publish policy (SIGNED OFF 2026-06-07, AMENDED 2026-06-08)

The published `data/transactions.json` is world-readable on GitHub Pages, so the policy is
applied **in-pipeline** (`scraper/policy.py`) before the feed is written — NOT in the
frontend, which would leak raw addresses in the public JSON. The raw CSV is transient
(temp dir, never committed), so the feed is the only artifact and already reflects these
choices. **Changing policy = re-run the scrape** (`scripts/refresh.ps1` makes that trivial).

Editor's decisions, and how each is enforced:

1. **Genuine sales only** → `conveyance_type in SALE_CONVEYANCE_TYPES` (`{"Sale"}`).
2. **~$1,000 floor** → `sale_price >= MIN_SALE_PRICE` (1000).
3. **Full street address** *(AMENDED 2026-06-08 — the editor reversed the original
   "street/block, no house number" choice)* → `policy._clean_address` KEEPS the house
   number (urban `225`, hyphenated range `1224-1226`, WI rural fire numbers
   `N5678`/`N12W3456`) and the road name. It still strips the redundant trailing postal
   `City, WI ZIP` suffix (`_strip_city_zip`; county + municipality are separate fields),
   removes any embedded parcel number, drops a stray leading `&`/trailing-comma
   artifacts, and collapses malformed `St, <num> St` duplications to the numbered form
   (e.g. `Prairie View Cir, 152692 Prairie View Cir` → `152692 Prairie View Cir`). The
   feed and table now carry full property addresses.
4. **Party names published; mailing addresses never** → `grantor` (seller) and `grantee`
   (buyer) NAMES are published and shown in the table; party mailing addresses are
   structurally absent (not fields on `Transaction`/`PublishedRecord`).
5. **Community-level map** → no per-record geocoordinates are published; the frontend
   aggregates by (county, municipality) and plots markers at **Census municipal
   centroids** generated by `tools/fetch_centroids.py` (one-off; re-run when the
   county set changes) into `frontend/src/lib/municipalities.js`. Names repeat across
   counties, so centroids are keyed `county|municipality`.
6. **All uses published, accurately classified** *(2026-06-09)* → commercial /
   manufacturing / multi-family sales are NOT excluded (they're genuine recorded sales),
   but each carries its DOR `property_use`. The frontend defaults to **Overall** with a
   Residential/Commercial selector; the 12-month median/KPI headline follows it
   (`price_history.json` is precomputed per use group).

7. **Buyer type published; financing and occupancy only as totals** *(2026-12-10,
   Claude's default — NOT yet confirmed by the editor)* → each record carries
   `buyer_type` (Individual / Company / Trust / Government / Other, from DOR's
   "Grantee Type"; the buyer's name already shows it). DOR's "Has Financing?" and
   "Primary Residence of Grantee?" answers are parsed onto `Transaction` but are NOT on
   `PublishedRecord`; `scraper/summary.py` publishes only counts (`market_mix` in the
   feed: cash purchases, company buyers, not-primary-residence, per use group x
   county). Never add those two fields to the public record without the editor.

**Split filings are merged into one sale** *(2026-12-21)* → when co-owners each
file a return for their share of one property, DOR lists one sale as several rows
at a fraction of the price (Harding, Oct 2026: two $175,000 lots filed as eight
$43,750 "sales"). `scraper/merge.py`, called from `parse_csv`, merges rows flagged
"Part of Parcel Transferred: less than 100%" that share county, municipality,
recorded date, buyer and address (parcel number where there is no address); the
price is summed and the seller reads "<first seller> and N others". An ordinary
sale of part of a parcel is untouched. Changing this rule needs a full re-backfill.

**Parcel number is withheld** (not on `PublishedRecord`): a free county GIS lookup on a
parcel number re-identifies the exact property, defeating decision (3). This extends the
editor's intent beyond her literal answers — flagged to her for confirmation. To re-include
it, add the field to `PublishedRecord` and map it in `policy.apply_policy`.

Live check: a 30-day window (the default — see `DATE_WINDOW_DAYS`) across the 6
counties yields ~**600 published** sales ≥ $1,000 (Marathon ~224, then Portage,
Lincoln, Shawano, Taylor, Langlade), full street addresses with no city/ZIP and no
parcel IDs, every municipality mapped. The frontend table shows address, seller,
buyer, and price, and defaults to the whole region/month with county, community, and
week drill-down filters plus a median-price-by-county chart.

## Known constraints / gotchas

- **Recording lag.** RETR reflects *recorded* transfers; there is a lag of days-to-weeks
  between sale, recording, and DOR posting. "This month" means recorded in the trailing
  30 days. Same lag the reference paper has.
- **Session timeout.** A scrape session must complete its paginated read within 15 minutes
  or the session is lost. Keep the run tight; do not interleave long sleeps.
- **Polite scraping.** Public data, but be a good citizen: one report download per county, run
  off-peak, identify a real UA. No hammering.
- **$0 / non-arms-length rows** will appear — see editorial decision #2.

## Engineering principles (apply to every change)

- **No overengineering.** Simple beats complex.
- **One correct path, no fallbacks.** No alternate sources, no silent degradation.
- **One way to do a thing**, not many.
- **Clarity over compatibility.** Clear code beats backward-compat hedging.
- **Fail fast and loudly.** Throw on unmet preconditions; never swallow.
- **No backups.** Trust the primary mechanism.
- **One responsibility per function/module.** Clean separation of concerns.
- **Surgical changes only.** Minimal, focused diffs.
- **Evidence-based debugging.** Minimal targeted logging; fix root causes, not symptoms.

## Repo layout

```
wpr-property-transactions/
├── CLAUDE.md                 # this file
├── README.md
├── requirements.txt
├── .gitignore
├── scraper/
│   ├── config.py             # counties, date window, URLs, selectors (single source of constants)
│   ├── models.py             # Transaction schema (dataclass) + JSON serialization
│   ├── tap.py                # Playwright: search -> Select All -> Generate Report -> CSV download
│   ├── parse.py              # DOR CSV rows -> Transaction objects (incl. property_use)
│   ├── merge.py              # co-owners' split filings -> one sale (called by parse_csv)
│   ├── policy.py             # editorial publish policy: filter + clean -> PublishedRecord
│   ├── scrape.py             # orchestration entry point; writes data/transactions.json
│   └── history.py            # rolling 12-mo aggregates from monthly pulls (both files below)
│   └── summary.py            # market_mix (feed) + weekly_summary.json; counts only
├── data/
│   ├── transactions.json     # static 30-day feed, committed, read by frontend
│   ├── weekly_summary.json   # last 7 recorded days: numbers, top 5 sales, a ready-to-run
│   │                         #   paragraph — for the newsletter (not yet wired into wpr-newsletter)
│   ├── price_history.json    # 60-mo (five years — all DOR publishes) medians+counts
│   │                         #   (All/Residential/Commercial x county); the frontend shows
│   │                         #   the trailing 12, uses the 12 before for true year-over-year
│   │                         #   (lib/history.js:trailingYear) and offers a 5-year view
│   ├── muni_history.json     # per-municipality single-family price lists for all 60
│   │                         #   months (prices only): the map time-lapse and the
│   │                         #   "Your town" report card (lib/muniHistory.js)
│   └── muni_medians.json     # per-municipality single-family 12-mo medians + counts
│                             #   (+ per-month price lists — prices only — so trailing
│                             #   medians recompute from raw prices; consumed by
│                             #   wpr-finance-tools, which applies a sample-size threshold)
├── tools/
│   └── fetch_centroids.py    # one-off: Census municipal centroids -> frontend lib
├── tests/                    # pytest: parse + policy (browser-free); run in CI
├── spike/
│   └── tap_spike.py          # throwaway selector-discovery script (not part of pipeline)
├── frontend/                 # Vite + React
│   ├── package.json
│   ├── vite.config.js        # base + publicDir(../data) + React-only manualChunks
│   ├── index.html
│   └── src/
│       ├── main.jsx
│       ├── App.jsx           # feed load, layered filtering, layout
│       ├── components/       # Masthead, SponsorBanner, KpiHero, BiggestDeals,
│       │                     #   PriceHistoryChart, PriceCharts, MarketBreakdown,
│       │                     #   TransactionTable, MunicipalityMap, ShareCard,
│       │                     #   Sparkline, SponsorTag, BookmarkButton,
│       │                     #   KpiDetailChart, LoadWhenVisible, ChartDataTable,
│       │                     #   TrendScrubber (SVG-only scrubbable KPI chart), MarketMix,
│       │                     #   PriceFall + PriceStrip (Market tab: one dot per sale, "compare a price"),
│       │                     #   DayStrip (sales per recorded day; sets the `day` filter),
│       │                     #   BuyerMix (buyer-type share per county),
│       │                     #   CommunityCard ("Your town" tab: one community's home prices)
│       ├── lib/              # format.js, use.js, wpr-logo.js, sponsor.js,
│       │                     #   municipalities.js (generated), useCountUp.js, embed.js
│       └── styles/           # tokens.css (design tokens) + app.css
└── .github/workflows/
    ├── scrape.yml            # MANUAL dispatch only, disabled in GitHub (DOR blocks hosted runners)
    ├── history.yml           # MANUAL dispatch only, disabled in GitHub (same reason)
    ├── freshness.yml         # daily: fail if the locally refreshed data is > 8 days old
    ├── test.yml              # pytest on push
    └── deploy.yml            # build + publish to GitHub Pages
```

**Community figures are 12-month windows, never single months** (2026-12-14): a
town sells too few homes in a month for a median. `lib/muniHistory.js` pools each
community's single-family prices over 12 months ending at each month; a typical
price needs 10 sales in the window (`MIN_TYPICAL_SALES`), and any percentage change
needs 50 in both windows — the same `MIN_YOY_SALES` floor as everywhere else.

`history.py` rewrites all three history files after every month it pulls and works
newest-first, so the five-year backfill (60 months x 6 counties, hours of
downloads) resumes where it stopped: a month absent from `muni_history.json` is a
month still to pull. Weekly runs re-pull only the trailing 2 months.

The history pipeline is separate from the weekly feed: `history.py` pulls each
(county, month) individually — TAP caps a search at 1000 rows, so a 12-month pull would
silently truncate — and aggregates per-use-group medians. Re-grouping uses (e.g. moving
Multi-family) requires a re-backfill, since group medians can't be recombined from
stored aggregates.

Module split mirrors separation of concerns: `tap.py` owns "drive TAP, return a CSV", `parse.py` owns
"grid -> records", `scrape.py` only orchestrates and writes. Constants live in `config.py`
only.

## WPR design system (frontend)

Matched to wausaupilotandreview.com (2026-07-04 brand pass):

- **Base:** white ground, ink `#111` (the site's exact body color), neutral
  hairline rules — the paper's newspaper aesthetic.
- **Type:** Oswald (headlines AND compact UI labels — the site's head/nav face),
  Merriweather (prose), JetBrains Mono (data / prices / parcel IDs). Tokens:
  `--font-display` / `--font-ui` / `--font-body` / `--font-data`.
- **Accents:** teal `#3A867C` / `#4aaba7` stays the shared WPR-widget DATA accent
  (charts, KPIs, buttons — consistent with `wpr-trails` / `wpr-river-conditions`);
  the paper's red `#dd3333` (typewriter roundel) is reserved for small editorial
  accents so data viz never reads alarmist. JS-side chart colors live in ONE
  place: `frontend/src/lib/palette.js`; CSS colors in `styles/tokens.css`.
- **Sponsor slot:** one config, `lib/sponsor.js`. With `SPONSOR.name` empty (vacant
  since 2026-10) the two in-tab banner positions show a dashed "Sponsorship
  available" card that mails `SPONSOR_CONTACT`; the top-of-page position and the
  Biggest Deals tag render nothing, so the list is not pushed down. Setting a name
  swaps every surface back to the sponsor. Paid links carry `rel="sponsored"`.
- **Analytics:** Google Analytics 4 on WPR's site property `G-CXWNY53DN1`
  (`lib/analytics.js`; Rowan's choice 2026-12-11). Production only — nothing loads
  in `npm run dev`. Tool hits carry the `rowanflynnpilot.github.io` hostname; the
  WordPress page view is counted separately by the site. Events: tab, county, day,
  copy_link, download_csv, bookmark, share_image, sponsor_inquiry {slot},
  sponsor_click {placement}. `page_location` is pinned to origin + path because the
  URL hash holds the reader's search text — never send that, or a typed price.
  (`G-J8MSZK5VYS`, seen in wpr-election-night fixtures, is Oneida County's — not ours.)
- **Logo:** wordmark + typewriter roundel embedded as base64 (`lib/wpr-logo.js`)
  to avoid hotlink failures; both render in the shared Masthead and ShareCard.
- Chart-led and map-led (Leaflet). Map bubbles: size = sale count, fill = median
  price on fixed breaks (`MAP_BREAKS`/`MAP_RAMP` in `lib/palette.js`); communities
  with fewer than 3 sales stay grey (a median of one or two sales is not typical).
  The **time-lapse** is a newsprint panel (white, ink type, heavy top rule):
  greyed OSM tiles, the same ramp made continuous (`MAP_LAPSE_STOPS` /
  `lapseColor`), bubbles interpolated between 12-month periods on
  `requestAnimationFrame` (stepped under reduced motion), a price line that is
  also the scrubber, and a re-ranking list of the six busiest markets
  (`components/MapLapse.jsx`).
- **No neon** (Rowan, 2026-12-14): no glows, pulsing dots, gradient strokes or
  dark-with-bright-colour panels for new visuals. Bold and professional means
  flat solid colour, straight data lines, crisp rules, strong type.
  The lead card and the town report are white newsprint panels too (ink line,
  heavy ink top rule) — they were dark posters until this date.
- **Tabbed layout (2026-12-10):** headline + KPI cards, then tabs — **Sales**
  (search, filters, the transaction list; the default), **Market trends** (biggest
  deals, charts, share image), **Your town** (pick a community: its typical home
  price, 5-year line, rank, share image), **Map** (last 30 days, or a playable
  time-lapse of home prices). The live WordPress embed is a 1,200px
  scrolling frame in a ~570-750px column, so as one long page the list sat ~15
  screens down. Keep the list one scroll from the top; new sections go in a tab.
- **Linkable views:** filters, sort and tab mirror into the URL hash
  (`lib/urlState.js`). Inside the WordPress iframe that is the frame's URL, so "Copy
  link" yields a link to the standalone tool, not the WordPress page.
- **Load budget:** the first paint ships only the app + React (~85 KB gz). recharts,
  Leaflet and html-to-image are reached only through lazy imports — chart sections
  and the map via `LoadWhenVisible`, KPI pop-outs via `KpiDetailChart`, image export
  on click. Keep it that way: never add a catch-all vendor chunk in `manualChunks`
  (it swallowed html-to-image and made every page preload all of recharts), and
  don't import recharts from an eagerly loaded component.
- **Tooltips (2026-12-15):** one style, `.chart-tip` (white box, ink outline).
  `TrendScrubber` takes a `tip(i)` prop for the box that follows the pointer;
  tiles, rows and the ring carry a `.tile-tip` child shown on hover/focus. They
  are `aria-hidden` decoration — the same figures stay in text or a data table.
- **Keeping a month (2026-12-15):** clicking, tapping or pressing Enter on a month
  of the lead chart keeps it (`kept` in `KpiHero`, `selected`/`onSelect` on
  `TrendScrubber`): the lead card, the six county tiles and the sales card show
  that month until "Back to <latest month>", a second click on it, Escape, or a
  change of chart period. A month older than the trailing year reads from
  `history.full`. The sales LIST cannot follow: the feed holds only the last 30
  days of individual sales, and history holds prices and counts, not records.
- **Bottom KPI cards (2026-12-15):** *Sales recorded* (bars with a tick for the
  same month a year earlier, hatched in-progress month, busiest/latest/average;
  its year-over-year chip compares complete months only), *Busiest communities*
  (six rows: sales bar + median price, which needs 3 sales; a name shared by a
  city and a town keeps its type), *How buyers paid* (`BuyerCard`: three flat
  meters from `market_mix` totals, each needing 10 answers; with a county
  selected a tick marks the six-county share). The ring and mini-bars are gone.
- **Bottom cards drive the list (2026-12-15):** a community row filters the Sales
  list to it (and its county) and scrolls the tabs into view; "Bought by a
  company" sets the Buyer filter; a sales bar keeps that month, the same `kept`
  as the lead chart. The loan and main-home meters are NOT clickable: those
  answers are published as totals only (decision 7), so no list can follow them.
- **Sales table sizing (2026-12-15):** above 900px the table is
  `table-layout: fixed` with percentage columns, so all eight columns fit the
  frame with no sideways scroll (auto layout hid Buyer and Price at embed
  widths). At 900px and below each row is a labelled card.
- **Land prices and repeat parties (2026-12-16, Market tab):** `LandPrices`
  gives the median price per acre by DOR use class for bare land ("Land only")
  of at least one acre (`lib/land.js`; a median needs 3 sales), and the sales
  list shows a per-acre line under the price of those sales. `RepeatParties`
  lists names on two or more of the last 30 days' sales as seller or buyer;
  a click searches the list for the name. Both read the 30-day feed only.
- **Every community, side by side (2026-12-21, Your town tab):** `TownStats`
  is a sortable table of all communities from `muni_history.json`: homes sold,
  typical price (10 sales), middle half of prices, change on the year before
  (50 sales in both years). A row click opens that community's report. The
  header also carries one sentence on the recording lag (`.data-lag`).
- **Chart accessibility:** every chart drawing is `aria-hidden` and paired with a
  `ChartDataTable` (visually hidden table, same numbers) — or with visible text that
  already carries every value. New charts follow the same rule.

## Dev environment

- **OS:** Windows. Shell: PowerShell 5.1 — **use `;` as the command separator, not `&&`**.
- **Python:** 3.14.0 on Windows.
- **Projects root:** `C:\Users\rpfly\Projects\wpr-property-transactions`
- **GitHub:** `RowanFlynnPilot`; use `gh` for repo ops.
- **Execution policy** (if scripts are blocked):
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
- **Playwright Chromium:** `python -m playwright install chromium` after `pip install`.

## Common commands

```powershell
# scraper
pip install -r requirements.txt ; python -m playwright install chromium
python -m scraper.scrape                 # run scrape -> data/transactions.json

# tests (browser-free: parse + editorial policy)
pip install -r requirements-dev.txt ; python -m pytest -q

# regenerate map centroids after changing COUNTIES (one-off)
python tools/fetch_centroids.py          # -> frontend/src/lib/municipalities.js

# spike (throwaway)
python spike/tap_spike.py

# frontend
cd frontend ; npm install ; npm run dev
npm run build                            # -> dist/, deployed to GitHub Pages
```

## Current status

- [x] Feasibility confirmed: DOR RETR is public, price-bearing, reachable from datacenter IP.
- [x] Scaffold + this CLAUDE.md.
- [x] Spike: TAP Advanced Search flow + CSV-export path confirmed end-to-end.
- [x] Scraper implemented against the CSV path; runs end-to-end and writes
      `data/transactions.json` (verified: 224 published sales for a live 30-day Marathon window).
- [x] Editorial policy signed off (2026-06-07) and enforced in scraper/policy.py:
      sales only, ~$1,000 floor, street/block addresses, no parcel ID, community-level map.
- [x] Scheduled refresh — **now local, not CI** (2026-08-17). Ran on GitHub Actions
      from 2026-06-08 until TAP began refusing hosted runners in multi-day clusters;
      `scripts/refresh.ps1` + Windows Task Scheduler (Sunday 06:00) replaced it. The
      workflows remain for manual dispatch and still upload a Playwright trace +
      screenshot on failure (tap.py honours `RETR_TRACE_DIR`).
- [x] Staleness is visible: the header shows "Sales recorded through <date>" and warns
      after 12 days, so a refresh that silently stops can't go unnoticed again.
      Operationally too (2026-10-04): `freshness.yml` turns red past 8 days, which the
      fleet-health digest and GitHub's failed-run email pick up.
- [x] Unit tests (`tests/`, pytest): address-redaction edge cases + price/date
      parsers; run on every push via `.github/workflows/test.yml`.
- [x] Frontend built (filterable/sortable table + price charts + community Leaflet
      map, WPR design system). Vite `publicDir` serves the committed feed.
- [x] GitHub Pages deploy (`deploy.yml`) live at
      https://rowanflynnpilot.github.io/wpr-property-transactions/ — redeploys on
      frontend or feed change. Embed this URL in the WordPress iframe.
