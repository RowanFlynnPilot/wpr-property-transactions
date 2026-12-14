// Helpers for reading the rolling 12-month history series.
import { pctChange } from "./format.js";

// Index of the most recent COMPLETE month that has a median — the month every
// headline reports.
//
// The current calendar month is always partial: DOR posts recordings with a
// days-to-weeks lag, so early in a month its median rests on a few dozen sales
// and swings week to week (it has been empty outright when the 1st-2nd fell on
// a weekend). Headlining it made the KPI number wobble with every refresh, so
// headlines skip it; the trend chart and table still show it, labelled partial.
//
// Returns -1 when no complete month has data (callers render nothing).
export function latestCompleteIndex(months, series, today = new Date()) {
  const current = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
  for (let i = (series?.length ?? 0) - 1; i >= 0; i--) {
    if (months[i] < current && series[i] != null) return i;
  }
  return -1;
}

// price_history.json carries 24 months so a month can be compared with the same
// month a year earlier. Everything on the page still shows a trailing year, so
// this reshapes the file into that year (months/series/counts, as before) plus
// `prior`: the same series twelve months earlier, index-aligned (null where the
// file does not reach back that far).
export function trailingYear(raw, span = 12) {
  if (!raw) return null;
  const n = raw.months.length;
  const start = Math.max(0, n - span);
  const cut = (byGroup, from, to) =>
    Object.fromEntries(
      Object.entries(byGroup).map(([g, geos]) => [
        g,
        Object.fromEntries(
          Object.entries(geos).map(([k, vals]) => [
            k,
            Array.from({ length: to - from }, (_, i) => (from + i >= 0 ? vals[from + i] ?? null : null)),
          ])
        ),
      ])
    );
  return {
    ...raw,
    months: raw.months.slice(start),
    series: cut(raw.series, start, n),
    counts: cut(raw.counts, start, n),
    prior: {
      series: cut(raw.series, start - span, n - span),
      counts: cut(raw.counts, start - span, n - span),
    },
    // Every month in the file (five years), for the long view of the lead chart.
    full: { months: raw.months, series: raw.series, counts: raw.counts },
  };
}

// Year-over-year change in the median for month `i`, or null when it should not
// be shown. A median of a few dozen sales swings 40-50% on its own (Langlade and
// Taylor did), so the comparison needs MIN_YOY_SALES in BOTH months. One rule
// for every place a year-over-year figure appears: lead card, county tiles,
// share image. momChange applies the same floor to this month vs. the one before.
export const MIN_YOY_SALES = 50;
export function yoyChange(history, group, geo, i) {
  if (i < 0) return null;
  const now = history.counts[group]?.[geo]?.[i] ?? 0;
  const before = history.prior?.counts[group]?.[geo]?.[i] ?? 0;
  if (Math.min(now, before) < MIN_YOY_SALES) return null;
  return pctChange(history.series[group][geo][i], history.prior.series[group][geo][i]);
}
export function momChange(history, group, geo, i) {
  if (i < 1) return null;
  const counts = history.counts[group]?.[geo] ?? [];
  if (Math.min(counts[i] ?? 0, counts[i - 1] ?? 0) < MIN_YOY_SALES) return null;
  return pctChange(history.series[group][geo][i], history.series[group][geo][i - 1]);
}

// The same floor for any two months of one series (used by the five-year view):
// the change from month j to month i, or null when either month is missing or
// has fewer than MIN_YOY_SALES sales.
export function floorChange(series, counts, i, j) {
  if (i < 0 || j < 0 || series[i] == null || series[j] == null) return null;
  if (Math.min(counts[i] ?? 0, counts[j] ?? 0) < MIN_YOY_SALES) return null;
  return pctChange(series[i], series[j]);
}
