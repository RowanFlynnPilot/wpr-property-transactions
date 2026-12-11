import { useMemo, useState } from "react";

// Sales by the day they were recorded: one bar per calendar day in the feed.
// Tapping a day filters the list to it; tapping it again clears it. Weekends
// are empty by nature — registers of deeds record on business days.
const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parse = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const long = (d) => d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });

export default function DayStrip({ records, from, to, selected, onSelect }) {
  const [hover, setHover] = useState(null);

  const days = useMemo(() => {
    const counts = new Map();
    for (const r of records) counts.set(r.recorded_date, (counts.get(r.recorded_date) ?? 0) + 1);
    const out = [];
    for (let d = parse(from); d <= parse(to); d.setDate(d.getDate() + 1)) {
      const key = iso(d);
      out.push({ key, date: new Date(d), count: counts.get(key) ?? 0 });
    }
    return out;
  }, [records, from, to]);

  const max = Math.max(1, ...days.map((d) => d.count));
  const shown = days.find((d) => d.key === (hover ?? selected));

  return (
    <section className="daystrip" aria-label="Sales by day recorded">
      <div className="daystrip-head">
        <h2>Sales by day recorded</h2>
        <span className="daystrip-read" aria-live="polite">
          {shown
            ? `${long(shown.date)} · ${shown.count} ${shown.count === 1 ? "sale" : "sales"}`
            : "Tap a day to see its sales"}
        </span>
        {selected && (
          <button type="button" className="daystrip-clear" onClick={() => onSelect("")}>
            Show all days
          </button>
        )}
      </div>
      <div className="daystrip-bars" onMouseLeave={() => setHover(null)}>
        {days.map((d) => (
          <button
            key={d.key}
            type="button"
            className={`daystrip-day${d.key === selected ? " on" : ""}${selected && d.key !== selected ? " dim" : ""}`}
            disabled={!d.count}
            aria-pressed={d.key === selected}
            aria-label={`${long(d.date)}: ${d.count} ${d.count === 1 ? "sale" : "sales"}`}
            onMouseEnter={() => setHover(d.key)}
            onFocus={() => setHover(d.key)}
            onBlur={() => setHover(null)}
            onClick={() => onSelect(d.key === selected ? "" : d.key)}
          >
            <span style={{ height: `${(d.count / max) * 100}%` }} />
          </button>
        ))}
      </div>
      <div className="daystrip-axis" aria-hidden="true">
        {days.map((d) => (
          <span key={d.key}>
            {d.date.getDay() === 1 ? d.date.toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
          </span>
        ))}
      </div>
    </section>
  );
}
