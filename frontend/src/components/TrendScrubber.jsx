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
  formatExtreme,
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
  // `broken` lifts the pen at missing months instead of bridging them — used for
  // the year-earlier line, where a missing month means "not comparable".
  const path = (series, broken = false) => {
    let d = "";
    let pen = false;
    series.forEach((v, i) => {
      if (v == null) {
        if (broken) pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${x(i).toFixed(2)} ${y(v).toFixed(2)} `;
      pen = true;
    });
    return d.trim();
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
    } else if (e.key === "Escape") onActive(null);
  };

  const line = kind === "line" ? path(values) : "";

  // The gap between this year and the same months a year earlier, split where
  // the lines cross: one shape for months above last year, one for below.
  const gap = { up: "", down: "" };
  if (kind === "line" && prior) {
    const tri = (pts, up) => {
      gap[up ? "up" : "down"] += `M${pts.map((q) => `${q[0].toFixed(2)} ${q[1].toFixed(2)}`).join(" L")} Z `;
    };
    for (let i = 0; i < n - 1; i++) {
      const [v0, v1, p0, p1] = [values[i], values[i + 1], prior[i], prior[i + 1]];
      if ([v0, v1, p0, p1].some((v) => v == null)) continue;
      const a0 = [x(i), y(v0)], a1 = [x(i + 1), y(v1)], b0 = [x(i), y(p0)], b1 = [x(i + 1), y(p1)];
      const d0 = v0 - p0, d1 = v1 - p1;
      if (d0 * d1 >= 0) {
        if (d0 + d1 !== 0) tri([a0, a1, b1, b0], d0 + d1 > 0);
      } else {
        const t = d0 / (d0 - d1);
        const c = [a0[0] + t * (a1[0] - a0[0]), a0[1] + t * (a1[1] - a0[1])];
        tri([a0, c, b0], d0 > 0);
        tri([c, a1, b1], d1 > 0);
      }
    }
  }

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
            {prior && <path className="scrub-prior" d={path(prior, true)} vectorEffect="non-scaling-stroke" />}
            {prior ? (
              <>
                <path className="scrub-gap up" d={gap.up} />
                <path className="scrub-gap down" d={gap.down} />
              </>
            ) : (
              <path d={`${line} L ${x(lastIdx)} 100 L ${x(first)} 100 Z`} fill={`url(#fill-${id})`} />
            )}
            <path className="scrub-line" d={line} vectorEffect="non-scaling-stroke" />
          </svg>
        ) : (
          <div className="scrub-bars" aria-hidden="true">
            {values.map((v, i) => (
              <span key={i} className={i === shown ? "on" : ""} style={{ height: `${100 - y(v ?? 0)}%` }} />
            ))}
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
