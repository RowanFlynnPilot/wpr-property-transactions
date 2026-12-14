import { useId, useRef } from "react";

// A smooth curve through the points that never overshoots them (monotone cubic),
// so a rounded line still passes exactly through every month's real value.
function curve(pts) {
  const n = pts.length;
  const f = (v) => v.toFixed(2);
  if (n < 3) return pts.map((q, i) => `${i ? "L" : "M"}${f(q[0])} ${f(q[1])}`).join(" ");
  const dx = [], slope = [], tan = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    slope[i] = (pts[i + 1][1] - pts[i][1]) / dx[i];
  }
  tan[0] = slope[0];
  tan[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    tan[i] =
      slope[i - 1] * slope[i] <= 0
        ? 0
        : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / slope[i - 1] + (dx[i] + 2 * dx[i - 1]) / slope[i]);
  }
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${f(pts[i][0] + h)} ${f(pts[i][1] + tan[i] * h)} ${f(pts[i + 1][0] - h)} ${f(pts[i + 1][1] - tan[i + 1] * h)} ${f(pts[i + 1][0])} ${f(pts[i + 1][1])}`;
  }
  return d;
}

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
// `kind="line"` draws the series as a smooth filled line over faint price guide
// lines, with an optional dashed `prior` (same months a year earlier); the gap
// between the two is spelled out at the month being read, not shaded across the
// whole chart. `kind="bars"` draws one bar per month.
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
    } else if (e.key === "Escape") onActive(null);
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
        {ticks.map((t) => (
          <span key={t} className="scrub-guide" style={{ top: `${y(t)}%` }} aria-hidden="true">
            <b>{formatExtreme(t)}</b>
          </span>
        ))}
        {kind === "line" ? (
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={`fill-${id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity="0.38" />
                <stop offset="70%" stopColor={color} stopOpacity="0.06" />
                <stop offset="100%" stopColor={color} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={`${line} L ${x(lastIdx)} 100 L ${x(first)} 100 Z`} fill={`url(#fill-${id})`} />
            {prior && <path className="scrub-prior" d={path(prior, true)} vectorEffect="non-scaling-stroke" />}
            <path className="scrub-glow" d={line} vectorEffect="non-scaling-stroke" />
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
            {gap && (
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
                  {gap.text}
                </span>
              </>
            )}
            <span
              className={`scrub-dot${active == null ? " rest" : ""}`}
              style={{ left: `${x(shown)}%`, top: `${y(values[shown])}%` }}
            />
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
