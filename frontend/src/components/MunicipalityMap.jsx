import { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Tooltip } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { median, money, muniLabel } from "../lib/format.js";
import { MUNI_CENTROIDS, REGION_CENTER, REGION_ZOOM } from "../lib/municipalities.js";
import { MAP_BREAKS, MAP_RAMP, MAP_THIN, INK } from "../lib/palette.js";
import { moneyCompact } from "../lib/format.js";
import ChartDataTable from "./ChartDataTable.jsx";
import { loadMuniHistory, splitKey, MIN_TYPICAL_SALES } from "../lib/muniHistory.js";
import { monthLong } from "../lib/format.js";
import { track } from "../lib/analytics.js";

// Case-insensitive centroid index: DOR and Census disagree on some capitalization
// (e.g. DOR "Mcmillan" vs Census "McMillan"), so match on lowercased keys.
const CENTROIDS_LC = Object.fromEntries(
  Object.entries(MUNI_CENTROIDS).map(([k, v]) => [k.toLowerCase(), v])
);

// Community-level map across the coverage area: one circle per municipality, sized
// by sale count, with median price in the tooltip. Per the editorial policy there
// are NO per-record coordinates in the feed — this aggregates by (county,
// municipality) and places markers at Census municipal centroids. Municipality
// names repeat across counties, so points are keyed by "county|municipality".
function radiusFor(count, max) {
  // sqrt scale so area ~ count; clamp to a legible range.
  return 6 + 22 * Math.sqrt(count / max);
}

// A median of one or two sales is just those sales; such bubbles stay grey. The
// floor is 3 for the 30-day view and MIN_TYPICAL_SALES for a 12-month window.
const MIN_FOR_COLOR = 3;
const fillFor = (p, floor) =>
  p.count < floor ? MAP_THIN : MAP_RAMP[MAP_BREAKS.filter((b) => p.medianPrice >= b).length];
// Milliseconds each 12-month period stays on screen while the time-lapse plays.
const FRAME_MS = 420;
const LEGEND = MAP_RAMP.map((color, i) => ({
  color,
  label:
    i === 0
      ? `Under ${moneyCompact(MAP_BREAKS[0])}`
      : i === MAP_RAMP.length - 1
        ? `${moneyCompact(MAP_BREAKS[i - 1])}+`
        : `${moneyCompact(MAP_BREAKS[i - 1])}–${moneyCompact(MAP_BREAKS[i])}`,
}));

export default function MunicipalityMap({ records, selectedKey, onSelect, onOpenTown }) {
  // "recent" = every sale in the 30-day feed (follows the page's filters);
  // "years" = single-family homes, one 12-month window at a time, playable.
  const [mode, setMode] = useState("recent");
  const [hist, setHist] = useState(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    let live = true;
    loadMuniHistory().then((d) => {
      if (!live || !d || d.frames.length < 2) return;
      setHist(d);
      setFrame(d.frames.length - 1);
    });
    return () => {
      live = false;
    };
  }, []);
  const lastFrame = hist ? hist.frames.length - 1 : 0;
  useEffect(() => {
    if (!playing) return undefined;
    const t = setInterval(() => {
      setFrame((f) => {
        if (f >= lastFrame) {
          setPlaying(false);
          return f;
        }
        return f + 1;
      });
    }, FRAME_MS);
    return () => clearInterval(t);
  }, [playing, lastFrame]);
  const years = mode === "years" && hist != null;
  const floor = years ? MIN_TYPICAL_SALES : MIN_FOR_COLOR;

  const recent = useMemo(() => {
    const groups = new Map();
    for (const r of records) {
      const key = `${r.county}|${r.municipality}`;
      if (!groups.has(key)) groups.set(key, { county: r.county, muni: r.municipality, prices: [] });
      groups.get(key).prices.push(r.sale_price);
    }
    const points = [];
    const missing = [];
    for (const [key, g] of groups) {
      const center = CENTROIDS_LC[key.toLowerCase()];
      const entry = { key, county: g.county, muni: g.muni, count: g.prices.length, medianPrice: median(g.prices) };
      if (center) points.push({ ...entry, center });
      else missing.push(entry);
    }
    // Draw order: grey (too few sales) underneath, then big bubbles before small,
    // so the coloured communities are never hidden.
    const thin = (p) => p.count < MIN_FOR_COLOR;
    points.sort((a, b) => thin(b) - thin(a) || b.count - a.count);
    return { points, missing };
  }, [records]);

  // Time-lapse: every community that appears in any window keeps one bubble for
  // the whole run (so bubbles grow and recolour instead of popping in and out),
  // and the size scale is fixed across the run.
  const lapse = useMemo(() => {
    if (!hist) return null;
    let max = 1;
    for (const f of hist.frames) for (const s of f.towns.values()) max = Math.max(max, s.count);
    const towns = hist.keys
      .map((key) => ({ key, ...splitKey(key), center: CENTROIDS_LC[key.toLowerCase()] }))
      .filter((t) => t.center);
    return { max, towns };
  }, [hist]);

  const current = years ? hist.frames[frame] : null;
  const points = years
    ? lapse.towns
        .map((t) => {
          const s = current.towns.get(t.key);
          return { key: t.key, county: t.county, muni: t.muni, center: t.center, count: s?.count ?? 0, medianPrice: s?.median ?? 0 };
        })
        .filter((p) => p.count > 0)
        .sort((a, b) => (b.count < floor) - (a.count < floor) || b.count - a.count)
    : recent.points;
  const missing = years ? [] : recent.missing;
  const maxCount = years ? lapse.max : points.reduce((m, p) => Math.max(m, p.count), 1);
  const click = years ? onOpenTown : onSelect;
  const period = years ? `12 months through ${monthLong(current.end)}` : "";

  return (
    <section className="map-section" aria-label="Transactions by community">
      <h2>{years ? "How home prices have moved" : "Where the sales were"}</h2>
      {hist && (
        <div className="map-modes" role="group" aria-label="Map view">
          {[["recent", "Last 30 days"], ["years", "Home prices over time"]].map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={mode === id}
              className={mode === id ? "on" : ""}
              onClick={() => {
                setPlaying(false);
                setMode(id);
                track("Map View", { view: id });
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <p className="map-hint">
        {years
          ? "Single-family homes only. Each step is a 12-month period: bubble size shows homes sold in it, color the typical (median) price. Click a community for its report."
          : `Bubble size shows the number of sales; color shows the median sale price. ${onSelect ? "Click a community to filter the page to it." : ""}`}
      </p>
      {years && (
        <div className="map-lapse">
          <button
            type="button"
            className="map-play"
            onClick={() => {
              if (!playing && frame >= lastFrame) setFrame(0);
              if (!playing) track("Map Play");
              setPlaying((p) => !p);
            }}
          >
            {playing ? "❚❚ Pause" : "▶ Play"}
          </button>
          <input
            type="range"
            min={0}
            max={lastFrame}
            value={frame}
            aria-label="12-month period"
            aria-valuetext={period}
            onChange={(e) => {
              setPlaying(false);
              setFrame(Number(e.target.value));
            }}
          />
          <output className="map-period" aria-live={playing ? "off" : "polite"}>
            {period}
            <small>
              {current.region.count.toLocaleString()} homes sold · typical price {money(current.region.median)}
            </small>
          </output>
        </div>
      )}
      <div className="map-legend" aria-hidden="true">
        <span className="map-legend-title">Median price</span>
        {LEGEND.map((l) => (
          <span key={l.label}>
            <i style={{ background: l.color }} />
            {l.label}
          </span>
        ))}
        <span>
          <i style={{ background: MAP_THIN }} />
          Fewer than {floor} sales
        </span>
      </div>
      <div className={`map-wrap${years ? " lapse" : ""}`}>
        {years && (
          <div className="map-year" aria-hidden="true">
            {current.end.slice(0, 4)}
          </div>
        )}
        <MapContainer
          center={REGION_CENTER}
          zoom={REGION_ZOOM}
          scrollWheelZoom={false}
          style={{ height: "100%", width: "100%" }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {points.map((p) => {
            const isSelected = !years && p.key === selectedKey;
            return (
              <CircleMarker
                key={p.key}
                center={p.center}
                radius={radiusFor(p.count, maxCount)}
                eventHandlers={click ? { click: () => click(p.county, p.muni) } : undefined}
                pathOptions={{
                  color: isSelected ? INK : "#ffffff",
                  fillColor: fillFor(p, floor),
                  fillOpacity: isSelected ? 0.95 : p.count < floor ? 0.5 : 0.85,
                  weight: isSelected ? 3 : 1.25,
                }}
              >
                <Tooltip direction="top">
                  <strong>{muniLabel(p.muni)}</strong> · {p.county} Co.
                  <br />
                  {p.count} {p.count === 1 ? "sale" : "sales"}
                  {p.count >= floor || !years ? ` · median ${money(p.medianPrice)}` : " · too few for a typical price"}
                  {click && (
                    <>
                      <br />
                      <em>{years ? "Click for this community’s report" : isSelected ? "Click to clear filter" : "Click to filter"}</em>
                    </>
                  )}
                </Tooltip>
              </CircleMarker>
            );
          })}
        </MapContainer>
      </div>
      <ChartDataTable
        caption={years ? `Single-family home sales by community, ${period}` : "Sales by community, last 30 days"}
        rows={[...points, ...missing].sort((a, b) => b.count - a.count)}
        columns={[
          { label: "Community", value: (d) => `${muniLabel(d.muni)}, ${d.county} County` },
          { label: "Sales", value: (d) => d.count },
          { label: "Median sale price", value: (d) => (d.count >= floor || !years ? money(d.medianPrice) : "Too few sales") },
        ]}
      />
      {missing.length > 0 && (
        <p className="map-missing">
          Not mapped (no centroid on file):{" "}
          {missing.map((m) => `${muniLabel(m.muni)} (${m.count})`).join(", ")}
        </p>
      )}
    </section>
  );
}
