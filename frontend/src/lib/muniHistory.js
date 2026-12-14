// Per-community single-family sale prices by month (data/muni_history.json), and
// the trailing-12-month windows built from them. A community sells too few homes
// in one month for a monthly median to mean anything, so everything here is a
// 12-month window ending at a given month — the map time-lapse and the community
// report card both read these.
import { median } from "./format.js";

// A typical price needs at least this many sales in the 12 months.
export const MIN_TYPICAL_SALES = 10;

let pending;
// Fetched once, on first use (the Map and Your-town tabs) — never with the page.
export function loadMuniHistory() {
  pending ??= fetch(`${import.meta.env.BASE_URL}muni_history.json`)
    .then((r) => (r.ok ? r.json() : null))
    .then((raw) => (raw ? buildWindows(raw) : null))
    .catch(() => null);
  return pending;
}

const quantile = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];

// raw -> { ends: [monthKey], frames: [{ end, region, towns: Map(key -> stats) }], keys }
// One frame per window; the file's final month is still in progress and is left out.
export function buildWindows(raw) {
  const months = raw.months.slice(0, -1);
  const frames = [];
  const keys = new Set();
  for (let e = 11; e < months.length; e++) {
    const pooled = new Map();
    for (let i = e - 11; i <= e; i++) {
      for (const [key, prices] of Object.entries(raw.monthly_prices[months[i]] ?? {})) {
        if (!pooled.has(key)) pooled.set(key, []);
        pooled.get(key).push(...prices);
      }
    }
    const towns = new Map();
    const all = [];
    for (const [key, prices] of pooled) {
      prices.sort((a, b) => a - b);
      all.push(...prices);
      keys.add(key);
      towns.set(key, {
        count: prices.length,
        median: median(prices),
        low: quantile(prices, 0.25),
        high: quantile(prices, 0.75),
      });
    }
    frames.push({ end: months[e], start: months[e - 11], towns, region: { count: all.length, median: median(all) } });
  }
  return { frames, keys: [...keys].sort() };
}

// "Marathon|Rib Mountain, Village of" -> { county, muni }
export const splitKey = (key) => {
  const i = key.indexOf("|");
  return { county: key.slice(0, i), muni: key.slice(i + 1) };
};
