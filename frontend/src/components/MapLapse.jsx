// Pieces of the map time-lapse "stage": the price-line scrubber and the
// re-ranking list of the busiest home markets. Hand-drawn (no chart library).
import { useState } from "react";
import { money, moneyCompact, monthLong, muniLabel } from "../lib/format.js";

// Regional typical price across every 12-month period, with the played part lit
// and a native range input laid over it — so drag, click and keyboard all work.
export function LapseTimeline({ frames, pos, period, onSeek }) {
  const vals = frames.map((f) => f.region.median);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const last = frames.length - 1;
  const x = (i) => (i / last) * 100;
  const y = (v) => 90 - ((v - min) / (max - min || 1)) * 76;
  const line = vals.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join("");
  const area = `${line}L100,100L0,100Z`;
  const i0 = Math.floor(pos);
  const i1 = Math.min(last, i0 + 1);
  const now = vals[i0] + (vals[i1] - vals[i0]) * (pos - i0);
  const pct = x(pos);
  // Period under the pointer (hover only — it does not move the playhead).
  const [hover, setHover] = useState(null);
  const at = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(last, Math.round(((e.clientX - r.left) / r.width) * last)));
  };
  return (
    <div className="lapse-line">
      <div className="lapse-plot">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <clipPath id="lapse-done">
              <rect x="0" y="0" width={pct} height="100" />
            </clipPath>
          </defs>
          <path d={area} className="lapse-area" />
          <path d={line} className="lapse-stroke" />
          <g clipPath="url(#lapse-done)">
            <path d={area} className="lapse-area done" />
            <path d={line} className="lapse-stroke done" />
          </g>
        </svg>
        <i className="lapse-rule" style={{ left: `${pct}%` }} aria-hidden="true" />
        <i className="lapse-dot" style={{ left: `${pct}%`, top: `${y(now)}%` }} aria-hidden="true" />
        <span className="lapse-end lo" style={{ top: `calc(${y(vals[0])}% - 1.2rem)` }} aria-hidden="true">{moneyCompact(vals[0])}</span>
        <span className="lapse-end hi" aria-hidden="true">{moneyCompact(vals[last])}</span>
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={Math.round(pos)}
          aria-label="12-month period"
          aria-valuetext={period}
          onChange={(e) => onSeek(Number(e.target.value))}
          onPointerMove={(e) => e.pointerType === "mouse" && setHover(at(e))}
          onPointerLeave={() => setHover(null)}
        />
        {hover != null && (
          <div
            className={`chart-tip scrub-tip${x(hover) > 50 ? " left" : ""}`}
            style={{ left: `${x(hover)}%` }}
            aria-hidden="true"
          >
            <strong>12 months through {monthLong(frames[hover].end)}</strong>
            <span>
              <em>Typical price</em>
              <b>{money(vals[hover])}</b>
            </span>
            <span>
              <em>Homes sold</em>
              <b>{frames[hover].region.count.toLocaleString()}</b>
            </span>
            <small>Click to jump here</small>
          </div>
        )}
      </div>
      <div className="lapse-years" aria-hidden="true">
        {frames.map((f, i) =>
          f.end.endsWith("-01") ? (
            <span key={f.end} style={{ left: `${x(i)}%` }}>
              {f.end.slice(0, 4)}
            </span>
          ) : null
        )}
      </div>
    </div>
  );
}

const ROW = 30; // px; matches .lapse-leaders li height

// rows: [{ key, county, muni, median, thin }] in a fixed order; each row slides
// to its current rank, so the list visibly reshuffles as the years play.
export function LapseLeaders({ rows, max, onOpen }) {
  const order = [...rows].sort((a, b) => a.thin - b.thin || b.median - a.median);
  const rank = new Map(order.map((r, i) => [r.key, i]));
  return (
    <div className="lapse-leaders">
      <h3>The busiest home markets, ranked by typical price</h3>
      <ol style={{ height: rows.length * ROW }}>
        {rows.map((r) => (
          <li key={r.key} style={{ transform: `translateY(${rank.get(r.key) * ROW}px)` }}>
            <button type="button" onClick={() => onOpen?.(r.county, r.muni)}>
              <span className="chart-tip tile-tip" aria-hidden="true">
                <strong>
                  {muniLabel(r.muni)} · {r.county} County
                </strong>
                <span>
                  <em>Typical price</em>
                  <b>{r.thin ? "Too few sales" : money(Math.round(r.median))}</b>
                </span>
                <span>
                  <em>Homes sold in the period</em>
                  <b>{r.count.toLocaleString()}</b>
                </span>
                <small>Click for this community’s report</small>
              </span>
              <span className="ll-rank">{rank.get(r.key) + 1}</span>
              <span className="ll-name">{muniLabel(r.muni)}</span>
              <span className="ll-bar">
                <i style={{ width: r.thin ? 0 : `${(r.median / max) * 100}%` }} />
              </span>
              <span className="ll-price">{r.thin ? "—" : money(Math.round(r.median / 100) * 100)}</span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
