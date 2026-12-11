import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import TrendScrubber from "./TrendScrubber.jsx";
import Sparkline from "./Sparkline.jsx";
import PriceStrip from "./PriceStrip.jsx";
import { money, moneyCompact, monthLong, monthName, pctChange, fmtPct, muniLabel, shortMuni } from "../lib/format.js";
import { matchesUse } from "../lib/use.js";
import { useCountUp } from "../lib/useCountUp.js";
import { TEAL, TEAL_BRIGHT, AMBER } from "../lib/palette.js";
import { BUCKETS, bucketLabel } from "../lib/buckets.js";
import { latestCompleteIndex } from "../lib/history.js";

// The pop-out charts are the only part of the hero that needs recharts; load
// them when a card is expanded rather than with the page.
const KpiDetailChart = lazy(() => import("./KpiDetailChart.jsx"));

function Delta({ value }) {
  if (value == null) return null;
  const dir = value > 0 ? "up" : value < 0 ? "down" : "flat";
  const glyph = value > 0 ? "▲" : value < 0 ? "▼" : "■";
  return (
    <span className={`delta ${dir}`}>
      {glyph} {fmtPct(value)}
    </span>
  );
}

function MoneyValue({ target }) {
  const v = useCountUp(target);
  return <span>{money(Math.round(v))}</span>;
}

function NumberValue({ target }) {
  const v = useCountUp(target);
  return <span>{Math.round(v).toLocaleString()}</span>;
}

function ExpandBtn({ onClick, label }) {
  return (
    <button
      type="button"
      className="kpi-expand"
      aria-label={`Expand ${label} chart`}
      title="Expand"
      onClick={onClick}
    >
      <svg
        width="13"
        height="13"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" />
      </svg>
    </button>
  );
}

// Compact in-card visuals for the two live-feed cards (hand-rolled so they stay
// crisp at thumbnail size, like Sparkline).
function MiniHBars({ rows, max }) {
  return (
    <div className="kpi-minibars">
      {rows.map((r) => (
        <div className="kpi-minibar" key={r.key}>
          <span className="kpi-minibar-label">{r.short}</span>
          <span className="kpi-minibar-track">
            <span className="kpi-minibar-fill" style={{ width: `${max ? (r.count / max) * 100 : 0}%` }} />
          </span>
          <span className="kpi-minibar-val">{r.count}</span>
        </div>
      ))}
    </div>
  );
}

// Premium market header: scope-aware (selected county or the whole region). The
// median + volume cards are driven by the 12-month history; the community + price
// range cards summarise the live 30-day feed. Each card's mini-chart expands into
// a full pop-out visual (in-flow, so it works embedded where the iframe
// auto-resizes its height and a fixed overlay would mis-position).
// Share of purchases made without a loan, as a ring. Needs a real sample.
function CashRing({ mix }) {
  const ok = mix && mix.financing_known >= 10;
  const share = ok ? mix.cash / mix.financing_known : 0;
  const C = 2 * Math.PI * 42;
  return (
    <article className="kpi-card kpi-ring-card">
      <div className="kpi-label">Paid without a loan · 30 days</div>
      <div className="kpi-ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="42" className="ring-track" />
          {ok && (
            <circle
              cx="50"
              cy="50"
              r="42"
              className="ring-value"
              strokeDasharray={`${share * C} ${C}`}
              transform="rotate(-90 50 50)"
            />
          )}
        </svg>
        <div className="kpi-ring-num">{ok ? `${Math.round(share * 100)}%` : "—"}</div>
      </div>
      <div className="kpi-meta">
        <span className="kpi-sub">
          {ok ? `${mix.cash} of ${mix.financing_known} sales` : "Not enough sales to say"}
        </span>
      </div>
    </article>
  );
}

const MIN_COUNTY_SALES = 25;

// One tile per county: latest complete month's median, the change on a year
// earlier, and the 12-month line. Clicking a tile scopes the whole tool to it.
function CountyStrip({ history, useGroup, selected, onSelect }) {
  const tiles = Object.keys(history.series[useGroup] ?? {})
    .filter((k) => k !== "Region")
    .map((county) => {
      const med = history.series[useGroup][county];
      const last = latestCompleteIndex(history.months, med);
      const sales = last < 0 ? 0 : history.counts[useGroup][county][last] ?? 0;
      const salesBefore = last < 0 ? 0 : history.prior?.counts[useGroup]?.[county]?.[last] ?? 0;
      // A median of a dozen sales swings 40-50% on its own; only compare months
      // that both rest on a real sample.
      const thin = Math.min(sales, salesBefore) < MIN_COUNTY_SALES;
      return {
        county,
        med,
        sales,
        thin,
        value: last < 0 ? null : med[last],
        yoy: last < 0 || thin ? null : pctChange(med[last], history.prior?.series[useGroup]?.[county]?.[last]),
      };
    });
  if (!tiles.length) return null;
  return (
    <div className="county-strip" role="group" aria-label="Median sale price by county">
      {tiles.map((t) => (
        <button
          key={t.county}
          type="button"
          className={`county-tile${selected === t.county ? " on" : ""}`}
          aria-pressed={selected === t.county}
          title={selected === t.county ? "Show all six counties" : `Show ${t.county} County only`}
          onClick={() => onSelect(t.county)}
        >
          <span className="county-name">{t.county}</span>
          <span className="county-value">{t.value == null ? "—" : moneyCompact(t.value)}</span>
          <span className="county-delta">
            {t.yoy == null ? <span className="kpi-sub">too few sales to compare</span> : <><Delta value={t.yoy} /> <span className="kpi-sub">YoY</span></>}
          </span>
          <Sparkline values={t.med} color={selected === t.county ? TEAL_BRIGHT : TEAL} />
        </button>
      ))}
    </div>
  );
}

export default function KpiHero({ history, records, mix, selectedCounty, onSelectCounty, use = "Overall", useGroup = "All" }) {
  const scopeName = selectedCounty ? `${selectedCounty} County` : "6-County Region";
  const useWord = use === "Overall" ? "" : `${use.toLowerCase()} `;
  const geoKey = selectedCounty || "Region";
  const [expanded, setExpanded] = useState(null);
  // Month under the pointer on each scrubbable chart; null = at rest.
  const [medAt, setMedAt] = useState(null);
  const [salesAt, setSalesAt] = useState(null);
  const detailRef = useRef(null);

  const stats = useMemo(() => {
    if (!history) return null;
    const months = history.months;
    const med = history.series[useGroup]?.[geoKey] ?? [];
    const cnt = history.counts[useGroup]?.[geoKey] ?? [];
    // The latest COMPLETE month — the current month is partial (see lib/history.js).
    const last = latestCompleteIndex(months, med);
    if (last < 0) return null;
    return {
      months,
      med,
      cnt,
      last,
      prior: history.prior?.series[useGroup]?.[geoKey] ?? [],
      medianNow: med[last],
      mom: pctChange(med[last], med[last - 1]),
      // True year over year: the same month one year earlier.
      yoy: pctChange(med[last], history.prior?.series[useGroup]?.[geoKey]?.[last]),
      totalSales: cnt.reduce((a, b) => a + (b || 0), 0),
      latestLabel: monthLong(months[last]),
    };
  }, [history, useGroup, geoKey]);

  // Live 30-day feed scoped to the current county + use selection.
  const scoped = useMemo(
    () => records.filter((r) => (!selectedCounty || r.county === selectedCounty) && matchesUse(r, use)),
    [records, selectedCounty, use]
  );

  const communities = useMemo(() => {
    const m = new Map();
    for (const r of scoped) {
      const key = `${r.county}|${r.municipality}`;
      if (!m.has(key))
        m.set(key, { key, label: muniLabel(r.municipality), short: shortMuni(r.municipality), county: r.county, count: 0 });
      m.get(key).count += 1;
    }
    return [...m.values()].sort((a, b) => b.count - a.count);
  }, [scoped]);

  const priceStats = useMemo(() => {
    const prices = scoped.map((r) => r.sale_price).sort((a, b) => a - b);
    if (!prices.length) return null;
    const q = (p) => prices[Math.min(prices.length - 1, Math.floor(p * prices.length))];
    const bins = BUCKETS.map((b) => ({
      label: bucketLabel(b),
      count: scoped.filter((r) => r.sale_price >= b[0] && r.sale_price < b[1]).length,
    }));
    return { p25: q(0.25), p50: q(0.5), p75: q(0.75), bins, prices, count: prices.length };
  }, [scoped]);

  const monthsData = useMemo(
    () =>
      stats
        ? stats.months.map((mk, i) => ({
            month: monthName(mk),
            monthFull: monthLong(mk),
            median: stats.med[i],
            sales: stats.cnt[i],
          }))
        : [],
    [stats]
  );

  const detail = useMemo(() => {
    if (!expanded || !stats) return null;
    const titles = {
      median: `Median ${useWord}sale price · ${scopeName} · 12-month trend`,
      sales: `Sales recorded · ${scopeName} · by month`,
      community: communities.length && `Most active ${useWord}communities · ${scopeName} · last 30 days`,
      range: priceStats && `Sale price distribution · ${scopeName} · last 30 days`,
    };
    return titles[expanded] ? { kind: expanded, title: titles[expanded] } : null;
  }, [expanded, stats, communities, priceStats, scopeName, useWord]);

  // Bring the pop-out into view on the standalone page (a no-op in the auto-height
  // embed, which simply grows to fit).
  useEffect(() => {
    if (detail && detailRef.current) {
      detailRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [detail]);

  if (!stats) return null;

  const trend =
    stats.yoy == null
      ? `${scopeName}'s ${useWord}median sale price was ${money(stats.medianNow)} in ${stats.latestLabel}.`
      : `${scopeName}'s ${useWord}median sale price is ${stats.yoy >= 0 ? "up" : "down"} ${fmtPct(
          stats.yoy
        ).replace(/[+−-]/, "")} from a year earlier — ${money(stats.medianNow)} in ${stats.latestLabel}.`;

  const topCommunity = communities[0];

  // The month the lead card is reading out: under the pointer, else the latest
  // complete month.
  const m = medAt ?? stats.last;
  const mMed = stats.med[m];
  const mYoy = pctChange(mMed, stats.prior[m]);
  const mMom = m > 0 ? pctChange(mMed, stats.med[m - 1]) : null;

  return (
    <section className="kpi" aria-label="Market summary">
      <div className="kpi-grid">
        <article className={`kpi-lead${medAt != null ? " scrubbing" : ""}`}>
          <ExpandBtn onClick={() => setExpanded("median")} label="median price trend" />
          <div className="kpi-lead-copy">
            <div className="kpi-lead-tags">
              <span className="kpi-scope">{scopeName}</span>
              {use !== "Overall" && <span className="kpi-use">{use}</span>}
            </div>
            <div className="kpi-label">
              Median {useWord}sale price · {monthLong(stats.months[m])}
              {m > stats.last && <span className="partial-tag"> · partial month</span>}
            </div>
            <div className="kpi-lead-value">
              {mMed == null ? "—" : medAt == null ? <MoneyValue target={mMed} /> : money(mMed)}
            </div>
            <div className="kpi-meta">
              {mYoy != null && (
                <span className={`kpi-chip ${mYoy >= 0 ? "up" : "down"}`}>
                  {mYoy >= 0 ? "▲" : "▼"} {fmtPct(mYoy).replace(/[+−-]/, "")} vs. a year earlier
                </span>
              )}
              {mMom != null && (
                <span className="kpi-chip quiet">
                  {mMom >= 0 ? "▲" : "▼"} {fmtPct(mMom).replace(/[+−-]/, "")} vs. prior month
                </span>
              )}
            </div>
            <p className="kpi-lead-note">
              {medAt == null
                ? trend
                : `${(stats.cnt[m] ?? 0).toLocaleString()} sales recorded` +
                  (stats.prior[m] != null ? ` · ${money(stats.prior[m])} a year earlier` : "")}
            </p>
          </div>
          <div className="kpi-lead-chart">
            <TrendScrubber
              kind="line"
              values={stats.med}
              prior={stats.prior.some((v) => v != null) ? stats.prior : null}
              labels={stats.months.map((k) => monthName(k)[0])}
              active={medAt}
              onActive={setMedAt}
              restIndex={stats.last}
              color={TEAL_BRIGHT}
              formatExtreme={moneyCompact}
              ariaLabel={`Median ${useWord}sale price by month, ${scopeName}`}
              describe={(i) =>
                `${monthLong(stats.months[i])}: ${stats.med[i] == null ? "no sales" : money(stats.med[i])}`
              }
            />
            <div className="kpi-lead-legend" aria-hidden="true">
              <span className="lg-now">Past 12 months</span>
              {stats.prior.some((v) => v != null) && (
                <>
                  <span className="lg-prior">A year earlier</span>
                  <span className="lg-up">Above it</span>
                  <span className="lg-down">Below it</span>
                </>
              )}
              <span className="lg-hint">Move across the chart to read any month</span>
            </div>
          </div>
        </article>

        <CountyStrip history={history} useGroup={useGroup} selected={selectedCounty} onSelect={onSelectCounty} />

        <article className="kpi-card">
          <ExpandBtn onClick={() => setExpanded("sales")} label="monthly sales" />
          <div className="kpi-label">
            {salesAt == null ? "Sales · past 12 months" : `Sales · ${monthLong(stats.months[salesAt])}`}
          </div>
          <div className="kpi-value">
            {salesAt == null ? (
              <NumberValue target={stats.totalSales} />
            ) : (
              (stats.cnt[salesAt] ?? 0).toLocaleString()
            )}
          </div>
          <div className="kpi-meta">
            <span className="kpi-sub">
              {salesAt == null
                ? `${Math.round(stats.totalSales / 12).toLocaleString()} / month avg`
                : salesAt > stats.last
                  ? "month still in progress"
                  : "recorded sales"}
            </span>
          </div>
          <div className="kpi-spark">
            <TrendScrubber
              kind="bars"
              values={stats.cnt}
              active={salesAt}
              onActive={setSalesAt}
              restIndex={stats.last}
              color={AMBER}
              ariaLabel={`Sales recorded by month, ${scopeName}`}
              describe={(i) => `${monthLong(stats.months[i])}: ${(stats.cnt[i] ?? 0).toLocaleString()} sales`}
            />
          </div>
        </article>

        <article className="kpi-card">
          {communities.length > 0 && (
            <ExpandBtn onClick={() => setExpanded("community")} label="most active communities" />
          )}
          <div className="kpi-label">Most active community · 30 days</div>
          {topCommunity ? (
            <>
              <div className="kpi-value kpi-value-text">{topCommunity.label}</div>
              <div className="kpi-meta">
                <span className="kpi-sub">
                  {topCommunity.count} {topCommunity.count === 1 ? "sale" : "sales"}
                  {selectedCounty ? "" : ` · ${topCommunity.county}`}
                </span>
              </div>
              <div className="kpi-spark">
                <MiniHBars rows={communities.slice(0, 3)} max={topCommunity.count} />
              </div>
            </>
          ) : (
            <div className="kpi-value">—</div>
          )}
        </article>

        <CashRing mix={mix} />

        <article className="kpi-card kpi-price">
          {priceStats && <ExpandBtn onClick={() => setExpanded("range")} label="price distribution" />}
          <div className="kpi-label">Where does a price fall? · last 30 days</div>
          {priceStats ? (
            <>
              <div className="kpi-value kpi-value-range">
                {moneyCompact(priceStats.p25)}–{moneyCompact(priceStats.p75)}
              </div>
              <div className="kpi-meta">
                <span className="kpi-sub">
                  half of all {useWord}sales fell in this range · median {moneyCompact(priceStats.p50)}
                </span>
              </div>
              <PriceStrip
                prices={priceStats.prices}
                p25={priceStats.p25}
                p50={priceStats.p50}
                p75={priceStats.p75}
                what={`${useWord}sales recorded ${
                  selectedCounty ? `in ${selectedCounty} County` : "across the six counties"
                } in the last 30 days`}
              />
            </>
          ) : (
            <div className="kpi-value">—</div>
          )}
        </article>
      </div>

      {detail && (
        <div className="kpi-detail" ref={detailRef}>
          <div className="kpi-detail-head">
            <h3>{detail.title}</h3>
            <button className="kpi-detail-close" onClick={() => setExpanded(null)} aria-label="Close chart">
              ×
            </button>
          </div>
          <div className="kpi-detail-chart">
            <Suspense fallback={<p className="chart-loading">Loading chart…</p>}>
              <KpiDetailChart
                kind={detail.kind}
                title={detail.title}
                monthsData={monthsData}
                communities={communities}
                priceStats={priceStats}
              />
            </Suspense>
          </div>
        </div>
      )}
    </section>
  );
}
