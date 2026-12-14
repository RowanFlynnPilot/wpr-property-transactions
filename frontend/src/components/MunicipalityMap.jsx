import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, CircleMarker, Tooltip } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { median, money, muniLabel } from "../lib/format.js";
import { MUNI_CENTROIDS, REGION_CENTER, REGION_ZOOM } from "../lib/municipalities.js";
import { MAP_BREAKS, MAP_RAMP, MAP_THIN, INK, MAP_LAPSE_STOPS, MAP_LAPSE_THIN, lapseColor } from "../lib/palette.js";
import { moneyCompact } from "../lib/format.js";
import ChartDataTable from "./ChartDataTable.jsx";
import { loadMuniHistory, splitKey, MIN_TYPICAL_SALES } from "../lib/muniHistory.js";
import { monthLong, pctChange } from "../lib/format.js";
import { LapseTimeline, LapseLeaders } from "./MapLapse.jsx";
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
// Milliseconds the time-lapse spends on each 12-month period. Playback glides
// between periods (sizes and colours are interpolated) unless the reader has
// asked for reduced motion, in which case it steps.
const FRAME_MS = 420;
const LEADERS = 6; // busiest communities shown in the re-ranking list
const lapseRadius = (count, max) => (count > 0 ? 3 + 24 * Math.sqrt(count / max) : 0);
const LAPSE_GRADIENT = `linear-gradient(90deg, ${MAP_LAPSE_STOPS.map(([, c]) => c).join(", ")})`;
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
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
  // Playhead, in periods; fractional while playing so bubbles glide.
  const [pos, setPos] = useState(0);
  const posRef = useRef(0);
  const go = (v) => {
    posRef.current = v;
    setPos(v);
  };
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    let live = true;
    loadMuniHistory().then((d) => {
      if (!live || !d || d.frames.length < 2) return;
      setHist(d);
      go(d.frames.length - 1);
    });
    return () => {
      live = false;
    };
  }, []);
  const lastFrame = hist ? hist.frames.length - 1 : 0;
  useEffect(() => {
    if (!playing) return undefined;
    const stepped = reducedMotion();
    let raf;
    let last = performance.now();
    let p = posRef.current;
    let drawn = 0;
    const tick = (now) => {
      // Cap the step so a backgrounded tab resumes where it paused.
      p = Math.min(lastFrame, p + Math.min(now - last, 100) / FRAME_MS);
      last = now;
      if (p >= lastFrame) {
        go(lastFrame);
        setPlaying(false);
        return;
      }
      // ~30 redraws a second is smooth here and halves the work of 190 bubbles.
      if (now - drawn >= 30) {
        drawn = now;
        go(stepped ? Math.floor(p) : p);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, lastFrame]);
  const frame = Math.round(pos);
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
    const peak = new Map();
    const total = new Map();
    for (const f of hist.frames)
      for (const [key, st] of f.towns) {
        peak.set(key, Math.max(peak.get(key) ?? 0, st.count));
        total.set(key, (total.get(key) ?? 0) + st.count);
      }
    // Biggest first, so small bubbles are drawn on top and stay clickable.
    const towns = hist.keys
      .map((key) => ({ key, ...splitKey(key), center: CENTROIDS_LC[key.toLowerCase()] }))
      .filter((t) => t.center)
      .sort((a, b) => peak.get(b.key) - peak.get(a.key));
    const leaders = [...total.keys()]
      .sort((a, b) => total.get(b) - total.get(a))
      .slice(0, LEADERS)
      .map((key) => ({ key, ...splitKey(key) }));
    let leaderMax = 1;
    for (const f of hist.frames)
      for (const l of leaders) leaderMax = Math.max(leaderMax, f.towns.get(l.key)?.median ?? 0);
    return { max: Math.max(1, ...peak.values()), towns, leaders, leaderMax };
  }, [hist]);

  // Everything the time-lapse draws, blended between the two periods the
  // playhead sits between. Text (tooltips, the data table) uses the nearer one.
  const current = years ? hist.frames[frame] : null;
  let blend = null;
  if (years) {
    const i0 = Math.floor(pos);
    const i1 = Math.min(lastFrame, i0 + 1);
    const t = pos - i0;
    const A = hist.frames[i0];
    const B = hist.frames[i1];
    const mix = (a, b) => a + (b - a) * t;
    blend = {
      town(key) {
        const a = A.towns.get(key);
        const b = B.towns.get(key);
        const near = t < 0.5 ? a : b;
        const solid = (a?.count ?? 0) >= floor && (b?.count ?? 0) >= floor;
        return {
          size: mix(a?.count ?? 0, b?.count ?? 0),
          count: near?.count ?? 0,
          thin: (near?.count ?? 0) < floor,
          medianPrice: solid ? mix(a.median, b.median) : near?.median ?? 0,
        };
      },
      median: mix(A.region.median, B.region.median),
      count: Math.round(mix(A.region.count, B.region.count)),
    };
  }
  const points = years
    ? lapse.towns.map((t) => ({ ...t, ...blend.town(t.key) }))
    : recent.points;
  const missing = years ? [] : recent.missing;
  const maxCount = years ? lapse.max : points.reduce((m, p) => Math.max(m, p.count), 1);
  const click = years ? onOpenTown : onSelect;
  const period = years ? `12 months through ${monthLong(current.end)}` : "";
  const first = years ? hist.frames[0] : null;
  const since = years && frame > 0 ? pctChange(current.region.median, first.region.median) : null;
  const sinceLabel = years ? (first.end.endsWith("-12") ? first.end.slice(0, 4) : monthLong(first.end)) : "";
  const seek = (v) => {
    setPlaying(false);
    go(v);
  };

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
          ? "Single-family homes only. Each step is a 12-month period: bubble size shows homes sold in it, color the typical (median) price. Press play, or drag across the price line."
          : `Bubble size shows the number of sales; color shows the median sale price. ${onSelect ? "Click a community to filter the page to it." : ""}`}
      </p>
      <div className={years ? "map-stage" : undefined}>
      {years && (
        <>
          <div className="map-lapse">
            <button
              type="button"
              className="map-play"
              onClick={() => {
                if (!playing && pos >= lastFrame) go(0);
                if (!playing) track("Map Play");
                setPlaying((p) => !p);
              }}
            >
              {playing ? "❚❚ Pause" : pos >= lastFrame ? "▶ Play" : pos > 0 ? "▶ Resume" : "▶ Play"}
            </button>
            <output className="map-period" aria-live={playing ? "off" : "polite"}>
              <span className="map-period-label">Typical home price · {period}</span>
              <strong>{money(Math.round(blend.median / 100) * 100)}</strong>
              <small>
                {since != null && (
                  <span className={`map-since ${since >= 0 ? "up" : "down"}`}>
                    {since >= 0 ? "▲" : "▼"} {(Math.abs(since) * 100).toFixed(1)}% vs. {sinceLabel}
                  </span>
                )}
                {blend.count.toLocaleString()} homes sold
              </small>
            </output>
          </div>
          <LapseTimeline frames={hist.frames} pos={pos} period={period} onSeek={seek} />
          <div className="map-legend lapse" aria-hidden="true">
            <span className="map-legend-title">Typical price</span>
            <span className="map-ramp">
              <i style={{ background: LAPSE_GRADIENT }} />
              <b>
                {MAP_LAPSE_STOPS.map(([v], i) => (
                  <em key={v}>
                    {moneyCompact(v)}
                    {i === MAP_LAPSE_STOPS.length - 1 ? "+" : ""}
                  </em>
                ))}
              </b>
            </span>
            <span>
              <i style={{ background: MAP_LAPSE_THIN }} />
              Fewer than {floor} sales
            </span>
          </div>
        </>
      )}
      {!years && (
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
      )}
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
                radius={years ? lapseRadius(p.size, maxCount) : radiusFor(p.count, maxCount)}
                eventHandlers={click ? { click: () => click(p.county, p.muni) } : undefined}
                pathOptions={
                  years
                    ? {
                        color: INK,
                        opacity: p.size > 0 ? (p.thin ? 0.25 : 0.55) : 0,
                        weight: 0.75,
                        fillColor: p.thin ? MAP_LAPSE_THIN : lapseColor(p.medianPrice),
                        fillOpacity: p.size > 0 ? (p.thin ? 0.45 : 0.92) : 0,
                      }
                    : {
                        color: isSelected ? INK : "#ffffff",
                        fillColor: fillFor(p, floor),
                        fillOpacity: isSelected ? 0.95 : p.count < floor ? 0.5 : 0.85,
                        weight: isSelected ? 3 : 1.25,
                      }
                }
              >
                <Tooltip direction="top">
                  <strong>{muniLabel(p.muni)}</strong> · {p.county} Co.
                  <br />
                  {p.count} {p.count === 1 ? "sale" : "sales"}
                  {p.count >= floor || !years ? ` · median ${money(Math.round(p.medianPrice))}` : " · too few for a typical price"}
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
      {years && (
        <LapseLeaders
          rows={lapse.leaders.map((l) => ({ ...l, ...blend.town(l.key), median: blend.town(l.key).medianPrice }))}
          max={lapse.leaderMax}
          onOpen={onOpenTown}
        />
      )}
      </div>
      <ChartDataTable
        caption={years ? `Single-family home sales by community, ${period}` : "Sales by community, last 30 days"}
        rows={[...points.filter((p) => p.count > 0), ...missing].sort((a, b) => b.count - a.count)}
        columns={[
          { label: "Community", value: (d) => `${muniLabel(d.muni)}, ${d.county} County` },
          { label: "Sales", value: (d) => d.count },
          { label: "Median sale price", value: (d) => (d.count >= floor || !years ? money(Math.round(d.medianPrice)) : "Too few sales") },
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
