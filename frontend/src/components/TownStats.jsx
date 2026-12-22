import { useEffect, useMemo, useState } from "react";
import { money, moneyCompact, monthLong, pctChange, muniLabel } from "../lib/format.js";
import { loadMuniHistory, splitKey, MIN_TYPICAL_SALES } from "../lib/muniHistory.js";
import { MIN_YOY_SALES } from "../lib/history.js";

// Every community in one sortable table: homes sold in the past 12 months, the
// typical (median) single-family price, the middle half of prices, and the
// change from the 12 months before. Same windows and floors as the town card.
const COLUMNS = [
  { key: "name", label: "Community" },
  { key: "county", label: "County", cls: "ts-county" },
  { key: "count", label: "Homes sold", num: true },
  { key: "median", label: "Typical price", num: true },
  { key: "range", label: "Middle half", num: true, cls: "ts-range", sortBy: "low" },
  { key: "change", label: "vs. year before", num: true },
];
const FIRST = 15;

export default function TownStats({ county, selectedKey, onSelect }) {
  const [data, setData] = useState(undefined);
  const [sort, setSort] = useState({ key: "count", dir: -1 });
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    loadMuniHistory().then((d) => live && setData(d));
    return () => {
      live = false;
    };
  }, []);

  const frames = data?.frames ?? [];
  const now = frames[frames.length - 1];
  const before = frames[frames.length - 13];

  const rows = useMemo(() => {
    if (!now) return [];
    const out = [];
    for (const [key, s] of now.towns) {
      const t = splitKey(key);
      if (county && t.county !== county) continue;
      const typical = s.count >= MIN_TYPICAL_SALES;
      const b = before?.towns.get(key);
      out.push({
        key,
        ...t,
        name: muniLabel(t.muni),
        count: s.count,
        median: typical ? s.median : null,
        low: typical ? s.low : null,
        high: typical ? s.high : null,
        change: b && Math.min(s.count, b.count) >= MIN_YOY_SALES ? pctChange(s.median, b.median) : null,
      });
    }
    const k = COLUMNS.find((c) => c.key === sort.key)?.sortBy ?? sort.key;
    // Blanks always sort last, whichever way the column runs.
    return out.sort((a, b) => {
      if (a[k] == null || b[k] == null) return (a[k] == null) - (b[k] == null) || b.count - a.count;
      return (typeof a[k] === "string" ? a[k].localeCompare(b[k]) : a[k] - b[k]) * sort.dir || b.count - a.count;
    });
  }, [now, before, county, sort]);

  if (data === undefined) return <p className="ts-note">Loading every community…</p>;
  if (!now || !rows.length) return null;
  const shown = all ? rows : rows.slice(0, FIRST);
  const period = `${monthLong(now.start)} to ${monthLong(now.end)}`;

  return (
    <section className="town-stats" aria-label="Home prices in every community">
      <h2>Every community, side by side</h2>
      <p className="mix-scope">
        Single-family home sales, {period}, in {county ? `${county} County` : "all six counties"}. Click a heading to
        sort, or a community to see its report above.
      </p>
      <table className="ts-table">
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th
                key={c.key}
                scope="col"
                className={`${c.num ? "num " : ""}${c.cls ?? ""}`}
                aria-sort={sort.key === c.key ? (sort.dir > 0 ? "ascending" : "descending") : "none"}
              >
                <button
                  type="button"
                  onClick={() =>
                    setSort((s) => ({ key: c.key, dir: s.key === c.key ? -s.dir : c.num ? -1 : 1 }))
                  }
                >
                  {c.label}
                  {sort.key === c.key ? (sort.dir > 0 ? " ▲" : " ▼") : ""}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.key} className={r.key === selectedKey ? "on" : ""}>
              <th scope="row">
                <button type="button" onClick={() => onSelect(r)} aria-pressed={r.key === selectedKey}>
                  {r.name}
                </button>
              </th>
              <td className="ts-county">{r.county}</td>
              <td className="num">{r.count}</td>
              <td className="num ts-price">{r.median == null ? "—" : money(r.median)}</td>
              <td className="num ts-range">
                {r.low == null ? "—" : `${moneyCompact(r.low)}–${moneyCompact(r.high)}`}
              </td>
              <td className={`num ${r.change == null ? "" : r.change >= 0 ? "up" : "down"}`}>
                {r.change == null ? "—" : `${r.change >= 0 ? "▲" : "▼"} ${(Math.abs(r.change) * 100).toFixed(1)}%`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > FIRST && (
        <button type="button" className="show-more" onClick={() => setAll((v) => !v)}>
          {all ? `Show the top ${FIRST}` : `Show all ${rows.length} communities`}
        </button>
      )}
      <p className="ts-note">
        A typical price needs {MIN_TYPICAL_SALES} sales in the 12 months; a change needs {MIN_YOY_SALES} in both
        years, so only the larger markets show one. “Middle half” is the range the middle 50% of sales fell in.
      </p>
    </section>
  );
}
