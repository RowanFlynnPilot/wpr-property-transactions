import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import TrendScrubber from "./TrendScrubber.jsx";
import { track } from "../lib/analytics.js";
import Sparkline from "./Sparkline.jsx";
import { money, moneyCompact, monthLong, monthName, fmtPct, pctChange, median, muniLabel, shortMuni } from "../lib/format.js";
import { matchesUse } from "../lib/use.js";
import { useCountUp } from "../lib/useCountUp.js";
import { TEAL, AMBER } from "../lib/palette.js";
import { latestCompleteIndex, yoyChange, momChange, floorChange, MIN_YOY_SALES } from "../lib/history.js";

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

// The busiest communities in the live 30-day feed: sales as a bar, and what a
// property there typically sold for. A typical price needs three sales, the
// same floor as the map.
const MIN_COMMUNITY_MEDIAN = 3;
function CommunityRows({ rows, max, total, selected, onSelect }) {
  // "Medford" the city and "Medford" the town share a short name: keep the
  // type on any name that appears twice.
  const shorts = rows.map((r) => r.short);
  return (
    <div className="kpi-rows">
      <div className="kpi-rows-head" aria-hidden="true">
        <span>Community</span>
        <span>Sales</span>
        <span>Median</span>
      </div>
      <ol>
        {rows.map((r) => {
          const med = r.prices.length >= MIN_COMMUNITY_MEDIAN ? median(r.prices) : null;
          const name = shorts.filter((x) => x === r.short).length > 1 ? r.label : r.short;
          return (
            <li key={r.key}>
              <button
                type="button"
                className={selected === r.key ? "on" : ""}
                aria-pressed={selected === r.key}
                aria-label={`${r.label}: ${r.count} sales. ${selected === r.key ? "Show all communities" : "Show these sales in the list"}`}
                onClick={() => onSelect(r.county, r.muni)}
              >
              <span className="chart-tip tile-tip" aria-hidden="true">
                <strong>{r.label}</strong>
                <span>
                  <em>Sales, last 30 days</em>
                  <b>{r.count}</b>
                </span>
                <span>
                  <em>Share of sales shown</em>
                  <b>{total ? `${Math.round((r.count / total) * 100)}%` : "—"}</b>
                </span>
                <span>
                  <em>Median price</em>
                  <b>{med == null ? "Too few sales" : money(med)}</b>
                </span>
                <small>
                  {r.county} County · {selected === r.key ? "Click to show all communities" : "Click to list these sales"}
                </small>
              </span>
              <span className="kr-name">{name}</span>
              <span className="kr-track">
                <span className="kr-fill" style={{ width: `${max ? (r.count / max) * 100 : 0}%` }} />
              </span>
              <span className="kr-count">{r.count}</span>
              <span className="kr-med">{med == null ? "—" : moneyCompact(med)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// Premium market header: scope-aware (selected county or the whole region). The
// median + volume cards are driven by the 12-month history; the community and
// buyer cards summarise the live 30-day feed. Each card's mini-chart expands into
// a full pop-out visual (in-flow, so it works embedded where the iframe
// auto-resizes its height and a fixed overlay would mis-position).

// Who bought, and how, as three flat meters. Each is a share of the sales that
// answered that question on the transfer return; under MIN_MIX_SALES it says so
// instead. With a county selected, a tick marks the six-county figure.
const MIN_MIX_SALES = 10;
function BuyerCard({ mix, regionMix, buyerType, onSelectBuyerType }) {
  const share = (x, n, d) => (x && x[d] >= MIN_MIX_SALES ? x[n] / x[d] : null);
  const rows = [
    ["Paid without a loan", "cash", "financing_known"],
    // The one meter the sales list can follow: buyer type is published per sale.
    ["Bought by a company", "company_buyers", "sales", "Company"],
    ["Not the buyer’s main home", "not_primary_residence", "residence_known"],
  ].map(([label, n, d, filter]) => ({
    label,
    filter,
    value: share(mix, n, d),
    region: share(regionMix, n, d),
    basis: mix ? `${mix[n].toLocaleString()} of ${mix[d].toLocaleString()}` : "",
  }));
  const pct = (x) => `${Math.round(x * 100)}%`;
  const lead = rows[0];
  return (
    <article className="kpi-card kpi-buyers">
      <div className="kpi-label">How buyers paid · 30 days</div>
      <div className="kpi-value">{lead.value == null ? "—" : pct(lead.value)}</div>
      <div className="kpi-meta">
        <span className="kpi-sub">
          {lead.value == null ? "Not enough sales to say" : `paid without a loan · ${lead.basis} sales`}
        </span>
      </div>
      <ul className="kpi-meters">
        {rows.map((r) => (
          <li key={r.label}>
            {r.filter && r.value != null ? (
              <button
                type="button"
                className={`km-label km-pick${buyerType === r.filter ? " on" : ""}`}
                aria-pressed={buyerType === r.filter}
                onClick={() => onSelectBuyerType(r.filter)}
              >
                {r.label}
                <i>{buyerType === r.filter ? "Showing in the list · clear" : "List these sales"}</i>
              </button>
            ) : (
              <span className="km-label">{r.label}</span>
            )}
            <span className="km-value">{r.value == null ? "—" : pct(r.value)}</span>
            <span className="km-track" aria-hidden="true">
              {r.value != null && <span className="km-fill" style={{ width: `${r.value * 100}%` }} />}
              {r.value != null && r.region != null && (
                <span className="km-tick" style={{ left: `${r.region * 100}%` }} />
              )}
            </span>
            <span className="km-basis">
              {r.value == null
                ? "Too few sales to say"
                : r.basis + (r.region != null ? ` · six counties ${pct(r.region)}` : "")}
            </span>
          </li>
        ))}
      </ul>
      <p className="kpi-foot">
        From buyers’ answers on the state transfer return. Loans and main-home answers are published as totals
        only, so the list cannot show them sale by sale.
      </p>
    </article>
  );
}

// One tile per county: latest complete month's median, the change on a year
// earlier, and the 12-month line. Clicking a tile scopes the whole tool to it.
// `monthKey` (a month kept on the lead chart) moves every tile to that month;
// a month older than the trailing year is read from the five-year series.
function CountyStrip({ history, useGroup, selected, onSelect, monthKey }) {
  const at = monthKey ? history.months.indexOf(monthKey) : -1;
  const fullAt = monthKey && at < 0 ? history.full?.months.indexOf(monthKey) ?? -1 : -1;
  const tiles = Object.keys(history.series[useGroup] ?? {})
    .filter((k) => k !== "Region")
    .map((county) => {
      const med = history.series[useGroup][county];
      if (fullAt >= 0) {
        const fMed = history.full.series[useGroup]?.[county] ?? [];
        const fCnt = history.full.counts[useGroup]?.[county] ?? [];
        return {
          county,
          med,
          month: monthLong(monthKey),
          sales: fCnt[fullAt] ?? 0,
          value: fMed[fullAt] ?? null,
          yoy: fMed[fullAt] == null ? null : floorChange(fMed, fCnt, fullAt, fullAt - 12),
        };
      }
      const last = at >= 0 ? at : latestCompleteIndex(history.months, med);
      return {
        county,
        med,
        month: last < 0 ? "" : monthLong(history.months[last]),
        sales: last < 0 ? 0 : history.counts[useGroup]?.[county]?.[last] ?? 0,
        value: last < 0 ? null : med[last],
        yoy: yoyChange(history, useGroup, county, last),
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
          onClick={() => onSelect(t.county)}
        >
          <span className="chart-tip tile-tip" aria-hidden="true">
            <strong>
              {t.county} County · {t.month}
            </strong>
            <span>
              <em>Median price</em>
              <b>{t.value == null ? "—" : money(t.value)}</b>
            </span>
            <span>
              <em>Change in a year</em>
              <b>{t.yoy == null ? "Too few sales" : `${t.yoy >= 0 ? "▲" : "▼"} ${fmtPct(t.yoy).replace(/[+−-]/, "")}`}</b>
            </span>
            <span>
              <em>Sales recorded</em>
              <b>{t.sales.toLocaleString()}</b>
            </span>
            <small>{selected === t.county ? "Click to show all six counties" : `Click to show ${t.county} County only`}</small>
          </span>
          <span className="county-name">{t.county}</span>
          <span className="county-value">{t.value == null ? "—" : moneyCompact(t.value)}</span>
          <span className="county-delta">
            {t.yoy == null ? <span className="kpi-sub">too few sales to compare</span> : <><Delta value={t.yoy} /> <span className="kpi-sub">YoY</span></>}
          </span>
          <Sparkline values={t.med} color={selected === t.county ? "#111111" : TEAL} />
        </button>
      ))}
    </div>
  );
}

export default function KpiHero({ history, records, mix, regionMix, selectedCounty, onSelectCounty, selectedCommunity, onSelectCommunity, buyerType, onSelectBuyerType, use = "Overall", useGroup = "All" }) {
  const scopeName = selectedCounty ? `${selectedCounty} County` : "6-County Region";
  const useWord = use === "Overall" ? "" : `${use.toLowerCase()} `;
  const geoKey = selectedCounty || "Region";
  const [expanded, setExpanded] = useState(null);
  // Month under the pointer on each scrubbable chart; null = at rest.
  const [medAt, setMedAt] = useState(null);
  const [salesAt, setSalesAt] = useState(null);
  // Lead chart period: the trailing year (with last year's line) or all five years.
  const [range, setRange] = useState("1y");
  // A month the reader clicked on the lead chart (its "YYYY-MM" key): the lead
  // card, the county tiles and the sales card stay on it until it is cleared.
  const [kept, setKept] = useState(null);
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
      // The year-earlier line follows the same floor as the percentages: a month
      // is drawn only when it and its year-ago twin both have enough sales.
      prior: (history.prior?.series[useGroup]?.[geoKey] ?? []).map((v, i) =>
        Math.min(cnt[i] ?? 0, history.prior.counts[useGroup]?.[geoKey]?.[i] ?? 0) >= MIN_YOY_SALES ? v : null
      ),
      // Sales in the same months a year earlier (drawn as a tick on each bar).
      priorCnt: history.prior?.counts[useGroup]?.[geoKey] ?? [],
      medianNow: med[last],
      // True year over year: the same month one year earlier.
      yoy: yoyChange(history, useGroup, geoKey, last),
      totalSales: cnt.reduce((a, b) => a + (b || 0), 0),
      latestLabel: monthLong(months[last]),
    };
  }, [history, useGroup, geoKey]);

  // The five-year series for the same scope; offered once the file reaches back
  // meaningfully further than the two years the 1-year view already uses.
  const long = useMemo(() => {
    const f = history?.full;
    if (!f) return null;
    const med = f.series[useGroup]?.[geoKey] ?? [];
    const cnt = f.counts[useGroup]?.[geoKey] ?? [];
    const last = latestCompleteIndex(f.months, med);
    if (last < 0 || med.filter((v) => v != null).length <= 24) return null;
    return { months: f.months, med, cnt, last };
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
        m.set(key, { key, label: muniLabel(r.municipality), short: shortMuni(r.municipality), county: r.county, muni: r.municipality, count: 0, prices: [] });
      m.get(key).count += 1;
      m.get(key).prices.push(r.sale_price);
    }
    return [...m.values()].sort((a, b) => b.count - a.count);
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
    };
    return titles[expanded] ? { kind: expanded, title: titles[expanded] } : null;
  }, [expanded, stats, communities, scopeName, useWord]);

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

  // The lead card reads from one of two series: the trailing year or five years.
  const five = range === "5y" && long != null;
  const v = five ? long : stats;
  // The month being read out: under the pointer, else the kept month, else the
  // latest complete month.
  const keptAt = kept ? v.months.indexOf(kept) : -1;
  const hasKept = keptAt >= 0;
  const m = medAt ?? (hasKept ? keptAt : v.last);
  const keptSalesAt = hasKept ? stats.months.indexOf(kept) : -1;
  const sAt = salesAt ?? (keptSalesAt >= 0 ? keptSalesAt : null);
  // The sales card. Year over year compares complete months only: the current
  // month is still filling in, its year-ago twin is not.
  const sumTo = (a) => a.slice(0, stats.last + 1).reduce((x, y) => x + (y || 0), 0);
  const [salesNow, salesPrior] = [sumTo(stats.cnt), sumTo(stats.priorCnt)];
  const comparable = (a, b) => (Math.min(a ?? 0, b ?? 0) >= MIN_YOY_SALES ? pctChange(a, b) : null);
  const salesYoy = stats.priorCnt.length ? comparable(salesNow, salesPrior) : null;
  const sAtYoy = sAt == null ? null : comparable(stats.cnt[sAt], stats.priorCnt[sAt]);
  let busiest = 0;
  for (let i = 1; i <= stats.last; i++) if ((stats.cnt[i] ?? 0) > (stats.cnt[busiest] ?? 0)) busiest = i;
  const hasPriorSales = stats.priorCnt.some((x) => x != null);
  const keep = (i) => setKept(i == null || v.months[i] === kept ? null : v.months[i]);
  // A line needs two comparable months in a row; a lone one draws nothing.
  const hasPriorLine = !five && stats.prior.some((p, i) => p != null && stats.prior[i + 1] != null);
  const mMed = v.med[m];
  const mYoy =
    mMed == null ? null : five ? floorChange(v.med, v.cnt, m, m - 12) : yoyChange(history, useGroup, geoKey, m);
  const mMom =
    mMed == null ? null : five ? floorChange(v.med, v.cnt, m, m - 1) : momChange(history, useGroup, geoKey, m);
  // Five-year view: the change from the SAME calendar month in the earliest year
  // that clears the sales floor (same month, so the season cancels out).
  let longBase = -1;
  if (five && mMed != null) {
    for (let b = m % 12; b < m - 12; b += 12) {
      if (floorChange(v.med, v.cnt, m, b) != null) {
        longBase = b;
        break;
      }
    }
  }
  const mLong = longBase < 0 ? null : floorChange(v.med, v.cnt, m, longBase);
  const arrow = (x) => `${x >= 0 ? "▲" : "▼"} ${fmtPct(x).replace(/[+−-]/, "")}`;
  const restNote =
    five && mLong != null
      ? `${scopeName}'s ${useWord}median sale price is ${mLong >= 0 ? "up" : "down"} ${fmtPct(mLong).replace(
          /[+−-]/,
          ""
        )} from ${monthLong(v.months[longBase])} — ${money(mMed)} in ${monthLong(v.months[m])}.`
      : trend;

  return (
    <section className="kpi" aria-label="Market summary">
      <div className="kpi-grid">
        <article className={`kpi-lead${medAt != null ? " scrubbing" : ""}${hasKept ? " kept" : ""}`}>
          <ExpandBtn onClick={() => setExpanded("median")} label="median price trend" />
          <div className="kpi-lead-copy">
            <div className="kpi-lead-tags">
              <span className="kpi-scope">{scopeName}</span>
              {use !== "Overall" && <span className="kpi-use">{use}</span>}
            </div>
            <div className="kpi-label">
              Median {useWord}sale price · {monthLong(v.months[m])}
              {m > v.last && <span className="partial-tag"> · partial month</span>}
            </div>
            <div className="kpi-lead-value">
              {mMed == null ? "—" : medAt == null && !hasKept ? <MoneyValue target={mMed} /> : money(mMed)}
            </div>
            <div className="kpi-meta">
              {mLong != null && (
                <span className={`kpi-chip ${mLong >= 0 ? "up" : "down"}`}>
                  {arrow(mLong)} vs. {monthLong(v.months[longBase])}
                </span>
              )}
              {mYoy != null && (
                <span className={`kpi-chip ${five ? "quiet" : mYoy >= 0 ? "up" : "down"}`}>
                  {arrow(mYoy)} vs. a year earlier
                </span>
              )}
              {mYoy == null && mLong == null && mMed != null && (
                <span className="kpi-chip quiet">
                  Too few sales to compare with {mMom == null ? "earlier months" : "a year earlier"}
                </span>
              )}
              {!five && mMom != null && <span className="kpi-chip quiet">{arrow(mMom)} vs. prior month</span>}
              {!five && mMom == null && mYoy != null && m > 0 && (
                <span className="kpi-chip quiet">Too few sales to compare with prior month</span>
              )}
            </div>
            <p className="kpi-lead-note">
              {medAt == null && !hasKept
                ? restNote
                : `${(v.cnt[m] ?? 0).toLocaleString()} sales recorded` +
                  (!five && stats.prior[m] != null ? ` · ${money(stats.prior[m])} a year earlier` : "")}
            </p>
          </div>
          <div className="kpi-lead-chart">
            {long && (
              <div className="kpi-range" role="group" aria-label="Chart period">
                {[["1y", "1 year"], ["5y", "5 years"]].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={range === id}
                    className={range === id ? "on" : ""}
                    onClick={() => {
                      setMedAt(null);
                      setKept(null);
                      setRange(id);
                      track("Chart Period", { period: id });
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            <TrendScrubber
              key={five ? "5y" : "1y"}
              kind="line"
              values={v.med}
              prior={hasPriorLine ? stats.prior : null}
              // Five years: a label at each January; one year: every month.
              labels={v.months.map((k) => (five ? (k.endsWith("-01") ? k.slice(0, 4) : "") : monthName(k)))}
              active={medAt}
              onActive={setMedAt}
              selected={hasKept ? keptAt : null}
              onSelect={keep}
              restIndex={v.last}
              color={TEAL}
              formatExtreme={moneyCompact}
              tip={(i) => {
                const chg =
                  v.med[i] == null
                    ? null
                    : five
                      ? floorChange(v.med, v.cnt, i, i - 12)
                      : yoyChange(history, useGroup, geoKey, i);
                return {
                  title: monthLong(v.months[i]) + (i > v.last ? " (partial month)" : ""),
                  rows: [
                    ["Median price", v.med[i] == null ? "—" : money(v.med[i])],
                    ...(!five && stats.prior[i] != null ? [["A year earlier", money(stats.prior[i])]] : []),
                    ...(chg != null ? [["Change in a year", `${chg >= 0 ? "▲" : "▼"} ${fmtPct(chg).replace(/[+−-]/, "")}`]] : []),
                    ["Sales recorded", (v.cnt[i] ?? 0).toLocaleString()],
                  ],
                };
              }}
              ariaLabel={`Median ${useWord}sale price by month, ${scopeName}`}
              describe={(i) =>
                `${monthLong(v.months[i])}: ${v.med[i] == null ? "no sales" : money(v.med[i])}`
              }
            />
            <div className="kpi-lead-legend" aria-hidden="true">
              <span className="lg-now">{five ? "Past 5 years, by month" : "Past 12 months"}</span>
              {hasPriorLine && (
<span className="lg-prior">Same months a year earlier</span>
              )}
              <span className="lg-hint">Move across the chart to read a month; click or tap one to keep it</span>
            </div>
          </div>
        </article>

        {hasKept && (
          <div className="kpi-kept" role="status">
            <span>
              Showing <strong>{monthLong(kept)}</strong>
              {keptAt > v.last ? " (partial month)" : ""} in the figures below
            </span>
            <button type="button" onClick={() => setKept(null)}>
              Back to {monthLong(v.months[v.last])}
            </button>
          </div>
        )}

        <CountyStrip
          history={history}
          useGroup={useGroup}
          selected={selectedCounty}
          onSelect={onSelectCounty}
          monthKey={hasKept ? kept : null}
        />

        <article className="kpi-card kpi-sales">
          <ExpandBtn onClick={() => setExpanded("sales")} label="monthly sales" />
          <div className="kpi-label">
            {sAt == null ? "Sales recorded · past 12 months" : `Sales recorded · ${monthLong(stats.months[sAt])}`}
          </div>
          <div className="kpi-value">
            {sAt == null ? (
              <NumberValue target={stats.totalSales} />
            ) : (
              (stats.cnt[sAt] ?? 0).toLocaleString()
            )}
          </div>
          <div className="kpi-meta">
            {sAt == null ? (
              salesYoy == null ? (
                <span className="kpi-sub">{Math.round(stats.totalSales / 12).toLocaleString()} a month on average</span>
              ) : (
                <span className={`kpi-chip ${salesYoy >= 0 ? "up" : "down"}`}>
                  {arrow(salesYoy)} vs. the same months a year earlier
                </span>
              )
            ) : sAt > stats.last ? (
              <span className="kpi-sub">month still in progress</span>
            ) : sAtYoy == null ? (
              <span className="kpi-sub">too few sales to compare with a year earlier</span>
            ) : (
              <span className={`kpi-chip ${sAtYoy >= 0 ? "up" : "down"}`}>{arrow(sAtYoy)} vs. a year earlier</span>
            )}
          </div>
          <div className="kpi-spark">
            <TrendScrubber
              kind="bars"
              values={stats.cnt}
              prior={hasPriorSales ? stats.priorCnt : null}
              labels={stats.months.map((k) => monthName(k)[0])}
              active={salesAt}
              onActive={setSalesAt}
              selected={keptSalesAt >= 0 ? keptSalesAt : null}
              // Same kept month as the lead chart: the tiles and this card follow.
              onSelect={(i) => setKept(i == null || stats.months[i] === kept ? null : stats.months[i])}
              restIndex={stats.last}
              color={AMBER}
              tip={(i) => ({
                title: monthLong(stats.months[i]) + (i > stats.last ? " (partial month)" : ""),
                rows: [
                  ["Sales recorded", (stats.cnt[i] ?? 0).toLocaleString()],
                  ...(stats.priorCnt[i] != null ? [["A year earlier", stats.priorCnt[i].toLocaleString()]] : []),
                  ["Median price", stats.med[i] == null ? "—" : money(stats.med[i])],
                ],
              })}
              ariaLabel={`Sales recorded by month, ${scopeName}`}
              describe={(i) => `${monthLong(stats.months[i])}: ${(stats.cnt[i] ?? 0).toLocaleString()} sales`}
            />
          </div>
          <dl className="kpi-facts">
            <div>
              <dt>Busiest month</dt>
              <dd>
                {monthName(stats.months[busiest])} · {(stats.cnt[busiest] ?? 0).toLocaleString()}
              </dd>
            </div>
            <div>
              <dt>Latest full month</dt>
              <dd>
                {monthName(stats.months[stats.last])} · {(stats.cnt[stats.last] ?? 0).toLocaleString()}
              </dd>
            </div>
            <div>
              <dt>Monthly average</dt>
              <dd>{Math.round(salesNow / (stats.last + 1)).toLocaleString()}</dd>
            </div>
          </dl>
          {hasPriorSales && (
            <p className="kpi-foot kpi-key" aria-hidden="true">
              Click a month to keep it. <i /> same month a year earlier
              <b /> month still in progress
            </p>
          )}
        </article>

        <article className="kpi-card kpi-communities">
          {communities.length > 0 && (
            <ExpandBtn onClick={() => setExpanded("community")} label="most active communities" />
          )}
          <div className="kpi-label">Busiest communities · 30 days</div>
          {topCommunity ? (
            <>
              <div className="kpi-value kpi-value-text">{topCommunity.label}</div>
              <div className="kpi-meta">
                <span className="kpi-sub">
                  {topCommunity.count} of {scoped.length.toLocaleString()} sales
                  {selectedCounty ? "" : ` · ${topCommunity.county} County`}
                </span>
              </div>
              <CommunityRows
                rows={communities.slice(0, 6)}
                max={topCommunity.count}
                total={scoped.length}
                selected={selectedCommunity}
                onSelect={onSelectCommunity}
              />
            </>
          ) : (
            <div className="kpi-value">—</div>
          )}
        </article>

        <BuyerCard
          mix={mix}
          regionMix={selectedCounty ? regionMix : null}
          buyerType={buyerType}
          onSelectBuyerType={onSelectBuyerType}
        />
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
              />
            </Suspense>
          </div>
        </div>
      )}
    </section>
  );
}
