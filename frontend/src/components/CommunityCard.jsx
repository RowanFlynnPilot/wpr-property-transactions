import { useEffect, useMemo, useRef, useState } from "react";
import TrendScrubber from "./TrendScrubber.jsx";
import ChartDataTable from "./ChartDataTable.jsx";
import { WPR_LOGO, WPR_MARK } from "../lib/wpr-logo.js";
import { money, moneyCompact, fmtPct, monthLong, pctChange, muniLabel } from "../lib/format.js";
import { TEAL } from "../lib/palette.js";
import { MIN_YOY_SALES } from "../lib/history.js";
import { loadMuniHistory, splitKey, MIN_TYPICAL_SALES } from "../lib/muniHistory.js";
import { track } from "../lib/analytics.js";

const ordinal = (n) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
// "Wausau, City of" -> "City of Wausau"
const fullName = (muni) => {
  const m = muni.match(/^(.*),\s*(City|Village|Town) of$/);
  return m ? `${m[2]} of ${m[1]}` : muni;
};
const unsigned = (x) => fmtPct(x).replace(/[+−-]/, "");

// "Your town": pick a community, get one screen on its home prices — the typical
// single-family price over the past 12 months, how that has moved, how it ranks,
// and an image to share. Every figure is a 12-month window (lib/muniHistory.js).
export default function CommunityCard({ county, municipality, onSelect, onSeeSales }) {
  const [data, setData] = useState(undefined); // undefined = loading, null = unavailable
  const [at, setAt] = useState(null);
  const [busy, setBusy] = useState(false);
  const poster = useRef(null);
  useEffect(() => {
    let live = true;
    loadMuniHistory().then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, []);
  const key = county && municipality ? `${county}|${municipality}` : "";
  useEffect(() => setAt(null), [key]);

  const frames = data?.frames ?? [];
  const last = frames.length - 1;

  const groups = useMemo(() => {
    const by = new Map();
    for (const k of data?.keys ?? []) {
      const { county: c, muni } = splitKey(k);
      if (!by.has(c)) by.set(c, []);
      by.get(c).push({ key: k, muni });
    }
    return [...by].sort((a, b) => a[0].localeCompare(b[0]));
  }, [data]);

  // The busiest communities, offered as one-tap picks before anything is chosen.
  const popular = useMemo(() => {
    if (last < 0) return [];
    return [...frames[last].towns]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 8)
      .map(([k]) => k);
  }, [frames, last]);

  const town = useMemo(() => {
    if (!key || last < 0) return null;
    const series = frames.map((f) => f.towns.get(key) ?? null);
    const now = series[last];
    // Changes are held to the same floor as every other comparison in the tool:
    // both 12-month windows need MIN_YOY_SALES sales.
    const change = (i, j) =>
      j >= 0 && series[i] && series[j] && Math.min(series[i].count, series[j].count) >= MIN_YOY_SALES
        ? pctChange(series[i].median, series[j].median)
        : null;
    // The earliest window that clears the floor, if it is at least two years back.
    const baseOf = (i) => {
      for (let b = 0; b <= i - 24; b++) if (change(i, b) != null) return b;
      return -1;
    };
    const ranked = [...frames[last].towns]
      .filter(([, s]) => s.count >= MIN_TYPICAL_SALES)
      .sort((a, b) => b[1].median - a[1].median)
      .map(([k]) => k);
    return { series, now, change, baseOf, rank: ranked.indexOf(key) + 1, ranked: ranked.length };
  }, [frames, key, last]);

  if (data === undefined) return <p className="town-status">Loading community prices…</p>;
  if (!data || last < 0) return <p className="town-status">Community price history is not available right now.</p>;

  const picker = (
    <label className="town-pick">
      <span>Choose a community</span>
      <select
        value={key}
        onChange={(e) => {
          const k = e.target.value;
          if (k) track("Town");
          onSelect(k ? splitKey(k) : null);
        }}
      >
        <option value="">Select…</option>
        {groups.map(([c, list]) => (
          <optgroup key={c} label={`${c} County`}>
            {list.map((t) => (
              <option key={t.key} value={t.key}>
                {muniLabel(t.muni)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );

  if (!town) {
    return (
      <section className="town" aria-label="Your town">
        <h2>Your town’s home prices</h2>
        <p className="town-intro">
          Pick a community to see what single-family homes there have sold for over the past 12 months, how
          that has changed, and how it compares with the rest of the region.
        </p>
        {picker}
        <div className="town-quick">
          <span>Most sales:</span>
          {popular.map((k) => {
            const t = splitKey(k);
            return (
              <button
                key={k}
                type="button"
                onClick={() => {
                  track("Town");
                  onSelect(t);
                }}
              >
                {muniLabel(t.muni)}
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  const i = at ?? last;
  const s = town.series[i];
  const through = monthLong(frames[i].end);
  const enough = s && s.count >= MIN_TYPICAL_SALES;
  const yoy = town.change(i, i - 12);
  const base = town.baseOf(i);
  const long = base < 0 ? null : town.change(i, base);
  const baseEnd = base < 0 ? "" : frames[base].end;
  // A window that is exactly one calendar year reads as that year.
  const baseLabel = baseEnd.endsWith("-12") ? baseEnd.slice(0, 4) : `the 12 months through ${monthLong(baseEnd)}`;
  const region = frames[i].region;
  const vsRegion = enough ? pctChange(s.median, region.median) : null;
  const values = town.series.map((x) => (x && x.count >= MIN_TYPICAL_SALES ? x.median : null));
  const drawable = values.filter((v) => v != null).length >= 2;
  const name = fullName(municipality);

  const save = async () => {
    if (!poster.current) return;
    track("Town Image");
    setBusy(true);
    try {
      const { toPng } = await import("html-to-image");
      const url = await toPng(poster.current, { pixelRatio: 2, cacheBust: true, backgroundColor: "#ffffff", skipFonts: true });
      const a = document.createElement("a");
      a.href = url;
      a.download = `wpr-home-prices-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png`;
      a.click();
    } catch (e) {
      console.error("town image export failed", e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="town" aria-label="Your town">
      <div className="town-bar">
        {picker}
        <div className="town-actions">
          <button type="button" className="town-btn" onClick={onSeeSales}>
            See recent sales here →
          </button>
          <button type="button" className="town-btn" onClick={save} disabled={busy}>
            {busy ? "Preparing…" : "⤓ Save image"}
          </button>
        </div>
      </div>

      <article className={`town-poster${at != null ? " scrubbing" : ""}`} ref={poster}>
        <header className="town-top">
          <span className="town-brand">
            <img className="town-mark" src={WPR_MARK} alt="" />
            <img className="town-logo" src={WPR_LOGO} alt="Wausau Pilot & Review" />
          </span>
          <span className="town-tag">Home price report</span>
        </header>
        <h2 className="town-name">{name}</h2>
        <div className="town-county">{county} County</div>

        <div className="town-main">
          <div className="town-copy">
            <div className="kpi-label">Typical home price · 12 months through {through}</div>
            <div className="town-value">{enough ? money(s.median) : "—"}</div>
            <div className="kpi-meta">
              {long != null && (
                <span className={`kpi-chip ${long >= 0 ? "up" : "down"}`}>
                  {long >= 0 ? "▲" : "▼"} {unsigned(long)} vs. {baseLabel}
                </span>
              )}
              {yoy != null && (
                <span className={`kpi-chip ${long == null ? (yoy >= 0 ? "up" : "down") : "quiet"}`}>
                  {yoy >= 0 ? "▲" : "▼"} {unsigned(yoy)} vs. a year earlier
                </span>
              )}
              {enough && i >= 12 && yoy == null && long == null && (
                <span className="kpi-chip quiet">Too few sales to compare with earlier years</span>
              )}
            </div>
            <p className="town-note">
              {enough
                ? `Half of the ${s.count.toLocaleString()} single-family homes sold here in those 12 months went for more than this, half for less.`
                : `${s ? s.count : "No"} single-family ${s?.count === 1 ? "home" : "homes"} sold here in those 12 months — too few to give a typical price.`}
            </p>
          </div>
          {drawable && (
            <div className="town-chart">
              <TrendScrubber
                kind="line"
                values={values}
                labels={frames.map((f) => (f.end.endsWith("-01") ? f.end.slice(0, 4) : ""))}
                active={at}
                onActive={setAt}
                restIndex={last}
                color={TEAL}
                formatExtreme={moneyCompact}
                tip={(j) => {
                  const x = town.series[j];
                  return {
                    title: `12 months through ${monthLong(frames[j].end)}`,
                    rows: [
                      ["Typical price", values[j] == null ? "Too few sales" : money(values[j])],
                      ["Homes sold", (x?.count ?? 0).toLocaleString()],
                      ...(values[j] != null ? [["Middle half", `${moneyCompact(x.low)}–${moneyCompact(x.high)}`]] : []),
                      ["Region", money(frames[j].region.median)],
                    ],
                  };
                }}
                ariaLabel={`Typical home price in ${name}, each 12-month period`}
                describe={(j) =>
                  `12 months through ${monthLong(frames[j].end)}: ${values[j] == null ? "too few sales" : money(values[j])}`
                }
              />
              <div className="kpi-lead-legend" aria-hidden="true">
                <span className="lg-now">Typical price, each 12-month period</span>
                <span className="lg-hint">Move across the chart to read any period</span>
              </div>
            </div>
          )}
        </div>

        <dl className="town-facts">
          <div>
            <dt>Homes sold</dt>
            <dd>{s ? s.count.toLocaleString() : 0}</dd>
            <small>
              {i >= 12 && town.series[i - 12]
                ? `${town.series[i - 12].count.toLocaleString()} in the 12 months before`
                : "in 12 months"}
            </small>
          </div>
          <div>
            <dt>Middle half sold for</dt>
            <dd>{enough ? `${moneyCompact(s.low)}–${moneyCompact(s.high)}` : "—"}</dd>
            <small>a quarter sold for less, a quarter for more</small>
          </div>
          <div>
            <dt>Against the region</dt>
            <dd>{vsRegion == null ? "—" : `${unsigned(vsRegion)} ${vsRegion >= 0 ? "above" : "below"}`}</dd>
            <small>six-county typical price {money(region.median)}</small>
          </div>
          {at == null && town.rank > 0 && (
            <div>
              <dt>Rank</dt>
              <dd>
                {ordinal(town.rank)} <span>of {town.ranked}</span>
              </dd>
              <small>highest-priced, among communities with {MIN_TYPICAL_SALES}+ sales</small>
            </div>
          )}
        </dl>
        <footer className="town-foot">
          <span>Single-family homes · Source: Wisconsin Department of Revenue</span>
          <span>wausaupilotandreview.com</span>
        </footer>
      </article>
      <ChartDataTable
        caption={`Typical single-family home price in ${name}, by 12-month period`}
        rows={frames.map((f, j) => ({ f, s: town.series[j], v: values[j] })).filter((r) => r.f.end.endsWith("-12") || r.f === frames[last])}
        columns={[
          { label: "12 months through", value: (r) => monthLong(r.f.end) },
          { label: "Homes sold", value: (r) => r.s?.count ?? 0 },
          { label: "Typical price", value: (r) => (r.v == null ? "Too few sales" : money(r.v)) },
        ]}
      />
    </section>
  );
}
