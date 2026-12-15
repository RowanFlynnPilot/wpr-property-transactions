import { useId, useRef } from "react";

// Straight segments through each month's value: nothing is smoothed.
const curve = (pts) => pts.map((q, i) => `${i ? "L" : "M"}${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join(" ");

// Two to four round values inside [lo, hi] for the faint price guide lines.
function guides(lo, hi) {
  const raw = (hi - lo) / 3;
  const pow = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((k) => k >= raw);
  const out = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push(t);
  return out;
}

// A hand-drawn, scrubbable 12-month chart for the KPI hero: move a pointer (or
// arrow keys) across it and the card reads out that month. SVG only — recharts
// stays out of the first paint (see the load budget in CLAUDE.md).
//
// `kind="line"` draws the series as a solid filled line over faint price guide
// lines, with an optional dashed `prior` (same months a year earlier); the gap
// between the two is spelled out at the month being read, not shaded across the
// whole chart. `kind="bars"` draws one bar per month.
// It is a slider to assistive tech: aria-valuetext carries the month's reading.
// `tip(i)` -> { title, rows: [[label, value]] } fills the tooltip that follows
// the pointer (or arrow keys); it is decoration for sighted readers only.
// `selected` / `onSelect(i)`: a click (or Enter) keeps a month, so the chart
// rests there instead of at `restIndex` until it is cleared with onSelect(null).
export default function TrendScrubber({
  kind = "line",
  values,
  prior,
  labels,
  active,
  onActive,
  describe,
  ariaLabel,
  color,
  restIndex,
  formatExtreme,
  tip,
  selected = null,
  onSelect,
}) {
  const ref = useRef(null);
  const down = useRef(null);
  const id = useId();
  const n = values.length;
  const shown = active ?? selected ?? restIndex;

  const nums = [...values, ...(prior ?? [])].filter((v) => v != null);
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  const span = hi - lo || 1;
  // Lines float in the middle 76% of the box; bars grow from the floor.
  const y = (v) => (kind === "bars" ? 100 - (v / (hi || 1)) * 100 : 88 - ((v - lo) / span) * 76);
  const x = (i) => (kind === "bars" ? ((i + 0.5) / n) * 100 : (i / (n - 1)) * 100);
  // `broken` lifts the pen at missing months instead of bridging them — used for
  // the year-earlier line, where a missing month means "not comparable".
  const path = (series, broken = false) => {
    const runs = [[]];
    series.forEach((v, i) => {
      if (v == null) {
        if (broken && runs[runs.length - 1].length) runs.push([]);
        return;
      }
      runs[runs.length - 1].push([x(i), y(v)]);
    });
    return runs.filter((r) => r.length > 1).map(curve).join(" ");
  };

  const indexAt = (clientX) => {
    const r = ref.current.getBoundingClientRect();
    const t = (clientX - r.left) / r.width;
    const i = kind === "bars" ? Math.floor(t * n) : Math.round(t * (n - 1));
    return Math.max(0, Math.min(n - 1, i));
  };
  const onKey = (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      onActive(Math.max(0, Math.min(n - 1, shown + (e.key === "ArrowLeft" ? -1 : 1))));
    } else if (e.key === "Escape") {
      onActive(null);
      onSelect?.(null);
    } else if (onSelect && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      onSelect(shown);
    }
  };

  const line = kind === "line" ? path(values) : "";

  // The gap to a year earlier, at the month being read: a bar between the two
  // lines and a plain-words tag ("$25k below a year earlier").
  let gap = null;
  if (kind === "line" && prior && formatExtreme && values[shown] != null && prior[shown] != null) {
    const diff = values[shown] - prior[shown];
    if (diff !== 0) {
      const [ya, yb] = [y(values[shown]), y(prior[shown])];
      gap = {
        up: diff > 0,
        top: Math.min(ya, yb),
        height: Math.abs(ya - yb),
        priorY: yb,
        text: `${formatExtreme(Math.abs(diff))} ${diff > 0 ? "above" : "below"} a year earlier`,
      };
    }
  }
  const ticks = kind === "line" && formatExtreme && hi > lo ? guides(lo, hi) : [];

  // 12-month high and low, among complete months only (the partial current
  // month can be an extreme on a handful of sales).
  let hiAt = -1, loAt = -1;
  if (kind === "line" && formatExtreme) {
    for (let i = 0; i <= restIndex; i++) {
      if (values[i] == null) continue;
      if (hiAt < 0 || values[i] > values[hiAt]) hiAt = i;
      if (loAt < 0 || values[i] < values[loAt]) loAt = i;
    }
    if (hiAt === loAt) hiAt = loAt = -1;
  }
  const edge = (i) => (x(i) < 12 ? " at-start" : x(i) > 88 ? " at-end" : "");
  const first = values.findIndex((v) => v != null);
  const lastIdx = n - 1 - [...values].reverse().findIndex((v) => v != null);

  return (
    <div className={`scrub scrub-${kind}${ticks.length ? " has-scale" : ""}`} style={{ "--scrub": color }}>
      <div
        ref={ref}
        className={`scrub-plot${onSelect ? " selectable" : ""}`}
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={shown}
        aria-valuetext={describe(shown)}
        onPointerMove={(e) => onActive(indexAt(e.clientX))}
        onPointerDown={(e) => {
          const i = indexAt(e.clientX);
          down.current = { i, x: e.clientX, y: e.clientY };
          onActive(i);
        }}
        // Not onClick: reading a month can reflow the card around the chart, and
        // a phone drops the click when the plot moves under the finger.
        onPointerUp={(e) => {
          const d = down.current;
          down.current = null;
          if (onSelect && d && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) onSelect(d.i);
        }}
        onPointerLeave={(e) => e.pointerType === "mouse" && onActive(null)}
        onBlur={() => onActive(null)}
        onKeyDown={onKey}
      >
        {ticks.map((t) => (
          <span key={t} className="scrub-guide" style={{ top: `${y(t)}%` }} aria-hidden="true">
            <b>{formatExtreme(t)}</b>
          </span>
        ))}
        {kind === "line" ? (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity="0.3" />
                <stop offset="100%" stopColor={color} stopOpacity="0.12" />
              </linearGradient>
            </defs>
            <path d={`${line} L ${x(lastIdx)} 100 L ${x(first)} 100 Z`} fill={`url(#fill-${id})`} />
            {prior && <path className="scrub-prior" d={path(prior, true)} vectorEffect="non-scaling-stroke" />}
            <path className="scrub-line" d={line} vectorEffect="non-scaling-stroke" />
          </svg>
        ) : (
          <div className="scrub-bars" aria-hidden="true">
            {values.map((v, i) => (
              <span
                key={i}
                className={`${i === shown ? "on" : ""}${i > restIndex ? " partial" : ""}`.trim()}
                style={{ height: `${100 - y(v ?? 0)}%` }}
              />
            ))}
            {/* Same month a year earlier: a tick across each bar's column. */}
            {prior?.map((v, i) =>
              v == null ? null : (
                <i key={`p${i}`} style={{ left: `${(i / n) * 100}%`, width: `${100 / n}%`, bottom: `${100 - y(v)}%` }} />
              )
            )}
          </div>
        )}
        {hiAt >= 0 &&
          [[hiAt, "hi", "High"], [loAt, "lo", "Low"]].map(([i, cls, word]) => (
            <span
              key={cls}
              className={`scrub-extreme ${cls}${edge(i)}`}
              style={{ left: `${x(i)}%`, top: `${y(values[i])}%` }}
              aria-hidden="true"
            >
              <i />
              <b>
                {word} {formatExtreme(values[i])}
              </b>
            </span>
          ))}
        {tip && active != null && (
          <div
            className={`chart-tip scrub-tip${x(active) > 50 ? " left" : ""}`}
            style={{ left: `${x(active)}%` }}
            aria-hidden="true"
          >
            <strong>{tip(active).title}</strong>
            {tip(active).rows.map(([k, v]) => (
              <span key={k}>
                <em>{k}</em>
                <b>{v}</b>
              </span>
            ))}
          </div>
        )}
        {kind === "line" && values[shown] != null && (
          <>
            <span className="scrub-cursor" style={{ left: `${x(shown)}%` }} />
            {gap && !(tip && active != null) && (
              <>
                <span
                  className={`scrub-gapbar ${gap.up ? "up" : "down"}`}
                  style={{ left: `${x(shown)}%`, top: `${gap.top}%`, height: `${gap.height}%` }}
                />
                <span className="scrub-dot prior" style={{ left: `${x(shown)}%`, top: `${gap.priorY}%` }} />
                <span
                  className={`scrub-tag ${gap.up ? "up" : "down"}${x(shown) > 50 ? " left" : ""}`}
                  style={{ left: `${x(shown)}%`, top: `${gap.top + gap.height / 2}%` }}
                  aria-hidden="true"
                >
                  <i>{gap.up ? "▲" : "▼"}</i> {gap.text}
                </span>
              </>
            )}
            <span
              className="scrub-dot"
              style={{ left: `${x(shown)}%`, top: `${y(values[shown])}%` }}
            />
          </>
        )}
      </div>
      {labels && (
        <div className="scrub-axis" aria-hidden="true">
          {labels.map((l, i) => (
            <span key={i} className={`${i === shown ? "on" : ""}${i === selected ? " sel" : ""}`.trim()}>
              {l}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
