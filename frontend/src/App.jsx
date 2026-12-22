import { lazy, useEffect, useMemo, useState } from "react";
import Masthead from "./components/Masthead.jsx";
import KpiHero from "./components/KpiHero.jsx";
import SponsorBanner from "./components/SponsorBanner.jsx";
import BiggestDeals from "./components/BiggestDeals.jsx";
import Filters from "./components/Filters.jsx";
import TransactionTable from "./components/TransactionTable.jsx";
import ShareCard from "./components/ShareCard.jsx";
import DayStrip from "./components/DayStrip.jsx";
import BuyerMix from "./components/BuyerMix.jsx";
import PriceFall from "./components/PriceFall.jsx";
import BookmarkButton from "./components/BookmarkButton.jsx";
import LoadWhenVisible from "./components/LoadWhenVisible.jsx";
import { weekStartISO, weekLabel, prettyDate } from "./lib/format.js";
import { matchesUse, historyGroup } from "./lib/use.js";
import { trailingYear } from "./lib/history.js";
import { readUrlState, writeUrlState } from "./lib/urlState.js";
import { downloadCsv } from "./lib/csv.js";
import { track } from "./lib/analytics.js";
import MarketMix from "./components/MarketMix.jsx";
import TownStats from "./components/TownStats.jsx";
import LandPrices from "./components/LandPrices.jsx";
import RepeatParties from "./components/RepeatParties.jsx";

// The Leaflet map is the heaviest dependency and sits below the fold, so it's
// code-split: the initial bundle excludes Leaflet and the map chunk streams in
// after first paint, behind a placeholder that reserves its height.
const MunicipalityMap = lazy(() => import("./components/MunicipalityMap.jsx"));
import CommunityCard from "./components/CommunityCard.jsx";
// Same for the chart sections: recharts is the single biggest dependency (~116 KB
// gzipped) and none of it is visible on arrival, so it loads as the reader scrolls
// toward it (LoadWhenVisible) instead of with the page.
const PriceHistoryChart = lazy(() => import("./components/PriceHistoryChart.jsx"));
const PriceCharts = lazy(() => import("./components/PriceCharts.jsx"));
const MarketBreakdown = lazy(() => import("./components/MarketBreakdown.jsx"));

const EMPTY_FILTERS = {
  use: "Overall",
  week: "",
  day: "",
  county: "",
  municipality: "",
  propertyType: "",
  buyerType: "",
  minPrice: 0,
  query: "",
};
const DEFAULT_SORT = { key: "sale_price", dir: "desc" };

// The page is tabbed so the sales list — what most readers come for — sits right
// under the headline numbers. On the WordPress page the tool is shown in a short
// scrolling frame; as one long page the list was ~15 screens down inside it.
const TABS = [
  { id: "sales", label: "Sales" },
  { id: "market", label: "Market trends" },
  { id: "town", label: "Your town" },
  { id: "map", label: "Map" },
];
const TAB_IDS = TABS.map((t) => t.id);

export default function App() {
  const [feed, setFeed] = useState(null);
  const [error, setError] = useState(false);
  const [history, setHistory] = useState(null);
  // Initial view comes from the URL hash (a shared link), then stays mirrored there.
  const [initial] = useState(() => readUrlState(EMPTY_FILTERS, DEFAULT_SORT, TAB_IDS));
  const [filters, setFilters] = useState(initial.filters);
  const [sort, setSort] = useState(initial.sort);
  const [tab, setTab] = useState(initial.tab);
  useEffect(() => {
    writeUrlState({ filters, sort, tab }, EMPTY_FILTERS, DEFAULT_SORT, TAB_IDS);
  }, [filters, sort, tab]);

  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}transactions.json`)
      .then((r) => {
        if (!r.ok) throw new Error(`feed ${r.status}`);
        return r.json();
      })
      .then(setFeed)
      .catch(() => setError(true));
    // Price history is optional — the page works without it (graceful null).
    fetch(`${import.meta.env.BASE_URL}price_history.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((raw) => setHistory(trailingYear(raw)))
      .catch(() => setHistory(null));
  }, []);

  const all = feed?.transactions ?? [];

  // Newest recorded sale in the feed, and whether the feed has fallen behind.
  // DOR posts with a days-to-weeks lag, so a few days back is normal; past
  // STALE_AFTER_DAYS means a scheduled scrape has been failing.
  const STALE_AFTER_DAYS = 12;
  const latestRecorded = useMemo(
    () => all.reduce((mx, r) => (r.recorded_date > mx ? r.recorded_date : mx), ""),
    [all]
  );
  const stale = useMemo(() => {
    if (!latestRecorded) return false;
    const [y, m, d] = latestRecorded.split("-").map(Number);
    return (Date.now() - new Date(y, m - 1, d)) / 86400000 > STALE_AFTER_DAYS;
  }, [latestRecorded]);

  const options = useMemo(
    () => ({
      // Weeks present in the feed, newest first, as { value: weekStartISO, label }.
      weeks: [...new Set(all.map((r) => weekStartISO(r.recorded_date)))]
        .sort()
        .reverse()
        .map((s) => ({ value: s, label: weekLabel(s) })),
      counties: [...new Set(all.map((r) => r.county))].sort(),
      propertyTypes: [...new Set(all.map((r) => r.property_type))].sort(),
      buyerTypes: [...new Set(all.map((r) => r.buyer_type).filter(Boolean))].sort(),
    }),
    [all]
  );

  // Community options are scoped to the selected county — municipality names repeat
  // across counties, so a community filter is only meaningful within one.
  const municipalities = useMemo(() => {
    const scoped = filters.county ? all.filter((r) => r.county === filters.county) : all;
    // The selected community stays listed even with no sales in the feed (it can be
    // picked on the Your-town tab from five years of history).
    return [...new Set([...scoped.map((r) => r.municipality), ...(filters.municipality ? [filters.municipality] : [])])].sort();
  }, [all, filters.county, filters.municipality]);

  // Filtering is layered: base (non-geographic) -> + county -> + municipality.
  // Each viz reads the layer that keeps it useful: the county chart sees all
  // counties (base), the community chart + map see the selected county (noMuni),
  // and the table/stats see the full selection (filtered).
  const base = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    return all.filter(
      (r) =>
        matchesUse(r, filters.use) &&
        (!filters.week || weekStartISO(r.recorded_date) === filters.week) &&
        (!filters.day || r.recorded_date === filters.day) &&
        (!filters.propertyType || r.property_type === filters.propertyType) &&
        (!filters.buyerType || r.buyer_type === filters.buyerType) &&
        r.sale_price >= filters.minPrice &&
        (!q ||
          r.address.toLowerCase().includes(q) ||
          r.municipality.toLowerCase().includes(q) ||
          r.grantor.toLowerCase().includes(q) ||
          r.grantee.toLowerCase().includes(q))
    );
  }, [all, filters.use, filters.week, filters.day, filters.propertyType, filters.buyerType, filters.minPrice, filters.query]);

  const filteredNoMuni = useMemo(
    () => (filters.county ? base.filter((r) => r.county === filters.county) : base),
    [base, filters.county]
  );

  const filtered = useMemo(() => {
    const rows = filters.municipality
      ? filteredNoMuni.filter((r) => r.municipality === filters.municipality)
      : filteredNoMuni;
    const { key, dir } = sort;
    const mul = dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      if (av < bv) return -1 * mul;
      if (av > bv) return 1 * mul;
      return 0;
    });
  }, [filteredNoMuni, filters.municipality, sort]);

  // The day strip counts every day under the current selection, so it reads the
  // list with the two date filters (week, day) lifted.
  const undated = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    return all.filter(
      (r) =>
        matchesUse(r, filters.use) &&
        (!filters.county || r.county === filters.county) &&
        (!filters.municipality || r.municipality === filters.municipality) &&
        (!filters.propertyType || r.property_type === filters.propertyType) &&
        (!filters.buyerType || r.buyer_type === filters.buyerType) &&
        r.sale_price >= filters.minPrice &&
        (!q ||
          r.address.toLowerCase().includes(q) ||
          r.municipality.toLowerCase().includes(q) ||
          r.grantor.toLowerCase().includes(q) ||
          r.grantee.toLowerCase().includes(q))
    );
  }, [all, filters]);
  const firstRecorded = useMemo(
    () => all.reduce((mn, r) => (r.recorded_date < mn ? r.recorded_date : mn), "9999"),
    [all]
  );

  // Click a county bar to focus on that county (clears any community); click the
  // selected one again to clear.
  const selectCounty = (c) => {
    if (filters.county !== c) track("County", { county: c });
    setFilters((f) =>
      f.county === c
        ? { ...f, county: "", municipality: "" }
        : { ...f, county: c, municipality: "" }
    );
  };

  // Click a map bubble to see that community's sales: filter to it and jump to
  // the Sales tab. Clicking the already-selected one clears the community.
  const selectMapPoint = (county, muni) => {
    const clearing = filters.county === county && filters.municipality === muni;
    setFilters((f) => (clearing ? { ...f, municipality: "" } : { ...f, county, municipality: muni }));
    if (!clearing) setTab("sales");
  };

  // The bottom cards under the headline filter the sales list: bring the list
  // into view so the reader sees it change (inside the WordPress frame this
  // scrolls the frame, not the page around it).
  const showList = () => {
    setTab("sales");
    requestAnimationFrame(() => document.querySelector(".tabs")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const selectCommunity = (county, muni) => {
    const clearing = filters.county === county && filters.municipality === muni;
    selectMapPoint(county, muni);
    if (!clearing) showList();
  };
  const selectBuyerType = (type) => {
    const clearing = filters.buyerType === type;
    setFilters((f) => ({ ...f, buyerType: clearing ? "" : type }));
    if (!clearing) showList();
  };

  const selectedKey =
    filters.county && filters.municipality
      ? `${filters.county}|${filters.municipality}`
      : null;

  const onSort = (key) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "sale_price" ? "desc" : "asc" }
    );

  if (error) {
    return (
      <>
        <Masthead />
        <main className="page">
          <p className="empty">Couldn’t load the transactions feed. Please try again later.</p>
        </main>
      </>
    );
  }

  if (!feed) {
    return (
      <>
        <Masthead />
        <main className="page">
          <p className="empty">Loading transactions…</p>
        </main>
      </>
    );
  }

  return (
    <>
      <Masthead />
      <main className="page">
        <SponsorBanner slot="top" />
        <header className="masthead">
          <div className="masthead-top">
            <h1>Property Transactions</h1>
            <BookmarkButton />
          </div>
          <p className="dek">
            Real estate sales recorded across Marathon, Lincoln, Langlade, Taylor,
            Shawano, and Portage counties, Wisconsin over the past month — property
            address, seller, buyer, and sale price. Source: Wisconsin Department of
            Revenue Real Estate Transfer Returns. Search for an address or a name, or
            filter by county, community, or week.
          </p>
          {/* Surface how current the feed is. Without this a failed scrape is
              invisible — the page keeps serving the last good data and looks fine. */}
          {latestRecorded && (
            <p className={`data-asof${stale ? " stale" : ""}`}>
              Sales recorded through <strong>{prettyDate(latestRecorded)}</strong>
              {feed.generated_on && <> · updated {prettyDate(feed.generated_on)}</>}
              {stale && <> · this feed is behind — a refresh may have failed</>}
            </p>
          )}
          {latestRecorded && (
            <p className="data-lag">
              A sale appears here after its deed is recorded with the county and posted by the state, which can
              take from a few days to a few weeks after closing.
            </p>
          )}
        </header>

      <KpiHero
        history={history}
        records={all}
        mix={feed.market_mix?.[historyGroup(filters.use)]?.[filters.county || "Region"]}
        regionMix={feed.market_mix?.[historyGroup(filters.use)]?.Region}
        selectedCounty={filters.county}
        onSelectCounty={selectCounty}
        selectedCommunity={selectedKey}
        onSelectCommunity={selectCommunity}
        buyerType={filters.buyerType}
        onSelectBuyerType={selectBuyerType}
        use={filters.use}
        useGroup={historyGroup(filters.use)}
      />
      <div className="tabs" role="tablist" aria-label="Sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls={`panel-${t.id}`}
            className={tab === t.id ? "tab active" : "tab"}
            onClick={() => {
              track("Tab", { tab: t.id });
              setTab(t.id);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "sales" && (
        <div role="tabpanel" id="panel-sales" aria-labelledby="tab-sales">
          <Filters
            options={{ ...options, municipalities }}
            filters={filters}
            // Week and day are two ways to pick dates: choosing one clears the other.
            onChange={(next) => setFilters(next.week !== filters.week ? { ...next, day: "" } : next)}
            onReset={() => setFilters(EMPTY_FILTERS)}
            resultCount={filtered.length}
            totalCount={all.length}
            onDownload={() => {
              track("Download CSV");
              downloadCsv(filtered, `wpr-property-sales-${feed.generated_on}.csv`);
            }}
          />
          <DayStrip
            records={undated}
            from={firstRecorded}
            to={latestRecorded}
            selected={filters.day}
            onSelect={(day) => {
              if (day) track("Day");
              setFilters((f) => ({ ...f, day, week: "" }));
            }}
          />
          <TransactionTable records={filtered} sort={sort} onSort={onSort} />
          <SponsorBanner label="Sponsored by" upsell slot="sales" />
        </div>
      )}

      {tab === "market" && (
        <div role="tabpanel" id="panel-market" aria-labelledby="tab-market">
          <PriceFall records={all} selectedCounty={filters.county} use={filters.use} />
          <BiggestDeals records={all} selectedCounty={filters.county} use={filters.use} />
          <SponsorBanner label="Sponsored by" upsell slot="market" />
          <MarketMix
            mix={feed.market_mix?.[historyGroup(filters.use)]?.[filters.county || "Region"]}
            records={filtered}
            scopeName={filters.county ? `${filters.county} County` : "6-County Region"}
            use={filters.use}
          />
          <BuyerMix records={base} selectedCounty={filters.county} use={filters.use} />
          <RepeatParties
            records={filteredNoMuni}
            scopeName={filters.county ? `${filters.county} County` : "the six counties"}
            onSelect={(name) => {
              track("Party");
              setFilters((f) => ({ ...f, query: name, municipality: "", day: "" }));
              showList();
            }}
          />
          <LandPrices
            records={filteredNoMuni}
            scopeName={filters.county ? `${filters.county} County` : "the six counties"}
          />
          <LoadWhenVisible minHeight={860} label="Loading the 12-month trend…">
            <PriceHistoryChart history={history} useGroup={historyGroup(filters.use)} use={filters.use} />
          </LoadWhenVisible>
          <LoadWhenVisible minHeight={700} label="Loading charts…">
            <PriceCharts
              records={filtered}
              communityRecords={filteredNoMuni}
              countyRecords={base}
              selected={filters.municipality}
              selectedCounty={filters.county}
              onSelectCounty={selectCounty}
            />
          </LoadWhenVisible>
          <LoadWhenVisible minHeight={700} label="Loading market breakdown…">
            <MarketBreakdown
              records={filtered}
              history={history}
              useGroup={historyGroup(filters.use)}
              use={filters.use}
            />
          </LoadWhenVisible>
          <ShareCard
            history={history}
            selectedCounty={filters.county}
            useGroup={historyGroup(filters.use)}
            use={filters.use}
          />
        </div>
      )}

      {tab === "town" && (
        <div role="tabpanel" id="panel-town" aria-labelledby="tab-town">
          <CommunityCard
            county={filters.county}
            municipality={filters.municipality}
            onSelect={(t) =>
              setFilters((f) => (t ? { ...f, county: t.county, municipality: t.muni } : { ...f, municipality: "" }))
            }
            onSeeSales={() => setTab("sales")}
          />
          <TownStats
            county={filters.county}
            selectedKey={selectedKey}
            onSelect={(t) => {
              setFilters((f) => ({ ...f, county: t.county, municipality: t.muni }));
              requestAnimationFrame(() =>
                document.querySelector(".tabs")?.scrollIntoView({ behavior: "smooth", block: "start" })
              );
            }}
          />
        </div>
      )}

      {tab === "map" && (
        <div role="tabpanel" id="panel-map" aria-labelledby="tab-map">
          <LoadWhenVisible minHeight={500} label="Loading map…">
            <MunicipalityMap
              records={filteredNoMuni}
              selectedKey={selectedKey}
              onSelect={selectMapPoint}
              onOpenTown={(county, muni) => {
                setFilters((f) => ({ ...f, county, municipality: muni }));
                setTab("town");
              }}
            />
          </LoadWhenVisible>
        </div>
      )}

      <footer className="colophon">
        Recorded transfers reflect a lag of days to weeks between sale, recording, and
        DOR posting. Non–arm’s-length and nominal transfers are excluded; only genuine
        sales of $1,000 or more are shown. A Wausau Pilot &amp; Review civic-data tool.
      </footer>
      </main>
    </>
  );
}
