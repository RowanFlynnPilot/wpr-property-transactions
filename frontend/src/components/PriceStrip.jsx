import { useMemo, useState } from "react";
import { money, moneyCompact } from "../lib/format.js";

// "Where does a price fall?" — every sale in the current scope is one dot,
// stacked along a log price axis (prices run $1k to millions; a linear axis
// would crush the homes into the left edge). The reader can type a price and
// see what share of recent sales it beats. The typed price never leaves the
// page: it is not put in the URL or the feed.
const COLS = 64;
const LO = 10000; // sales under $10k share the first column
const TICKS = [10000, 30000, 100000, 300000, 1000000, 3000000, 10000000];
const DOT_STEP = 4; // px between stacked dots
const MAX_HEIGHT = 112;

export default function PriceStrip({ prices, p25, p50, p75, what }) {
  const [raw, setRaw] = useState("");
  const price = Number(raw.replace(/\D/g, "")) || null;

  const { dots, pos, step, height, hi } = useMemo(() => {
    const hi = Math.max(prices[prices.length - 1], LO * 10);
    const pos = (v) => Math.max(0, Math.min(1, Math.log(Math.max(v, LO) / LO) / Math.log(hi / LO)));
    const stacks = new Array(COLS).fill(0);
    const dots = prices.map((p) => {
      const c = Math.min(COLS - 1, Math.floor(pos(p) * COLS));
      return { p, c, k: stacks[c]++ };
    });
    const tallest = Math.max(...stacks);
    const step = Math.min(DOT_STEP, MAX_HEIGHT / tallest);
    return { dots, pos, step, height: tallest * step + 6, hi };
  }, [prices]);

  const n = prices.length;
  const below = price == null ? 0 : prices.filter((p) => p < price).length;
  const pct = Math.round((below / n) * 100);
  const verdict =
    price == null
      ? `Type a price to see where it falls among the ${n.toLocaleString()} ${what}.`
      : below === 0
        ? `${money(price)} is at the bottom of the ${n.toLocaleString()} ${what}.`
        : below === n
          ? `${money(price)} is higher than all ${n.toLocaleString()} ${what}.`
          : `${money(price)} is higher than ${pct}% of the ${n.toLocaleString()} ${what}.`;

  const tone = (p) =>
    price != null ? (p < price ? "below" : "above") : p >= p25 && p <= p75 ? "mid" : "out";

  return (
    <div className="pstrip">
      <div className="pstrip-copy">
        <label className="pstrip-field">
          <span className="pstrip-field-label">Compare a price</span>
          <span className="pstrip-input">
            <span aria-hidden="true">$</span>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="e.g. 250,000"
              value={raw}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, "").slice(0, 9);
                setRaw(digits ? Number(digits).toLocaleString() : "");
              }}
            />
          </span>
        </label>
        <p className={`pstrip-verdict${price != null ? " on" : ""}`} aria-live="polite">
          {verdict}
        </p>
      </div>

      <div className="pstrip-chart" aria-hidden="true">
        <div className="pstrip-plot" style={{ height }}>
          <span
            className="pstrip-band"
            style={{ left: `${pos(p25) * 100}%`, width: `${(pos(p75) - pos(p25)) * 100}%` }}
          />
          <span className="pstrip-median" style={{ left: `${pos(p50) * 100}%` }} />
          <svg width="100%" height={height}>
            {dots.map((d, i) => (
              <circle
                key={i}
                className={tone(d.p)}
                cx={`${((d.c + 0.5) / COLS) * 100}%`}
                cy={height - 2 - (d.k + 0.5) * step}
                r={step * 0.4}
              />
            ))}
          </svg>
          {price != null && (
            <span className="pstrip-you" style={{ left: `${pos(price) * 100}%` }}>
              <em className={pos(price) > 0.8 ? "flip" : ""}>Your price</em>
            </span>
          )}
        </div>
        <div className="pstrip-axis">
          {TICKS.filter((t) => t <= hi).map((t) => (
            <span key={t} style={{ left: `${pos(t) * 100}%` }}>
              {t === LO ? "≤" : ""}
              {moneyCompact(t)}
            </span>
          ))}
        </div>
        <div className="pstrip-key">
          <span className="k-dot">One dot = one sale</span>
          <span className="k-band">Middle 50%</span>
          <span className="k-med">Median</span>
        </div>
      </div>
    </div>
  );
}
