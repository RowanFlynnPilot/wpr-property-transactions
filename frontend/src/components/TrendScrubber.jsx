import { useId, useRef } from "react";

// A hand-drawn, scrubbable 12-month chart for the KPI hero: move a pointer (or
// arrow keys) across it and the card reads out that month. SVG only — recharts
// stays out of the first paint (see the load budget in CLAUDE.md).
//
// `kind="line"` draws the series as a filled line with an optional dashed
// `prior` (same months a year earlier); `kind="bars"` draws one bar per month.
// It is a slider to assistive tech: aria-valuetext carries the month's reading.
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
}) {
  const ref = useRef(null);
  const id = useId();
  const n = values.length;
  const shown = active ?? restIndex;

  const nums = [...values, ...(prior ?? [])].filter((v) => v != null);
  const lo = Math.min(...nums);
  const hi = Math.max(...nums);
  const span = hi - lo || 1;
  // Lines float in the middle 76% of the box; bars grow from the floor.
  const y = (v) => (kind === "bars" ? 100 - (v / (hi || 1)) * 100 : 88 - ((v - lo) / span) * 76);
  const x = (i) => (kind === "bars" ? ((i + 0.5) / n) * 100 : (i / (n - 1)) * 100);
  const path = (series) =>
    series
      .map((v, i) => (v == null ? null : [x(i), y(v)]))
      .filter(Boolean)
      .map(([px, py], i) => `${i ? "L" : "M"}${px.toFixed(2)} ${py.toFixed(2)}`)
      .join(" ");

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
    } else if (e.key === "Escape") onActive(null);
  };

  const line = kind === "line" ? path(values) : "";
  const first = values.findIndex((v) => v != null);
  const lastIdx = n - 1 - [...values].reverse().findIndex((v) => v != null);

  return (
    <div className={`scrub scrub-${kind}`} style={{ "--scrub": color }}>
      <div
        ref={ref}
        className="scrub-plot"
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={shown}
        aria-valuetext={describe(shown)}
        onPointerMove={(e) => onActive(indexAt(e.clientX))}
        onPointerDown={(e) => onActive(indexAt(e.clientX))}
        onPointerLeave={(e) => e.pointerType === "mouse" && onActive(null)}
        onBlur={() => onActive(null)}
        onKeyDown={onKey}
      >
        {kind === "line" ? (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity="0.42" />
                <stop offset="100%" stopColor={color} stopOpacity="0" />
              </linearGradient>
            </defs>
            {prior && <path className="scrub-prior" d={path(prior)} vectorEffect="non-scaling-stroke" />}
            <path d={`${line} L ${x(lastIdx)} 100 L ${x(first)} 100 Z`} fill={`url(#fill-${id})`} />
            <path className="scrub-line" d={line} vectorEffect="non-scaling-stroke" />
          </svg>
        ) : (
          <div className="scrub-bars" aria-hidden="true">
            {values.map((v, i) => (
              <span key={i} className={i === shown ? "on" : ""} style={{ height: `${100 - y(v ?? 0)}%` }} />
            ))}
          </div>
        )}
        {kind === "line" && values[shown] != null && (
          <>
            <span className="scrub-cursor" style={{ left: `${x(shown)}%` }} />
            <span className="scrub-dot" style={{ left: `${x(shown)}%`, top: `${y(values[shown])}%` }} />
          </>
        )}
      </div>
      {labels && (
        <div className="scrub-axis" aria-hidden="true">
          {labels.map((l, i) => (
            <span key={i} className={i === shown ? "on" : ""}>
              {l}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
