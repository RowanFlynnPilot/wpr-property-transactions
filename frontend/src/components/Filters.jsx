import { useState } from "react";
import { track } from "../lib/analytics.js";
import { muniLabel } from "../lib/format.js";
import { USE_OPTIONS } from "../lib/use.js";

// Controlled filter bar. Owns no state itself — App holds the filter object and
// the derived option lists, so the table, charts, and map all react together.
export default function Filters({ options, filters, onChange, onReset, resultCount, totalCount, onDownload }) {
  const set = (patch) => onChange({ ...filters, ...patch });
  const [copied, setCopied] = useState(false);
  const copyLink = async () => {
    track("Copy Link");
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Embedded frames are often denied clipboard access; show the link to copy.
      window.prompt("Copy this link:", window.location.href);
    }
  };

  return (
    <section className="filters" aria-label="Filter transactions">
      <div className="filter-field filter-search">
        <label htmlFor="f-q">Find an address, buyer or seller</label>
        <input
          id="f-q"
          type="search"
          placeholder="e.g. Grand Ave, Wausau, a name…"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
        />
      </div>

      <div className="filter-field">
        <label htmlFor="f-use">Property use</label>
        <select
          id="f-use"
          value={filters.use}
          onChange={(e) => set({ use: e.target.value })}
        >
          {USE_OPTIONS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-field">
        <label htmlFor="f-week">Week</label>
        <select
          id="f-week"
          value={filters.week}
          onChange={(e) => set({ week: e.target.value })}
        >
          <option value="">Whole month</option>
          {options.weeks.map((w) => (
            <option key={w.value} value={w.value}>
              {w.label}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-field">
        <label htmlFor="f-county">County</label>
        <select
          id="f-county"
          value={filters.county}
          onChange={(e) => set({ county: e.target.value, municipality: "" })}
        >
          <option value="">All counties</option>
          {options.counties.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-field">
        <label htmlFor="f-muni">Community</label>
        <select
          id="f-muni"
          value={filters.municipality}
          disabled={!filters.county}
          onChange={(e) => set({ municipality: e.target.value })}
        >
          <option value="">{filters.county ? "All communities" : "Pick a county first"}</option>
          {options.municipalities.map((m) => (
            <option key={m} value={m}>
              {muniLabel(m)}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-field">
        <label htmlFor="f-type">Property type</label>
        <select
          id="f-type"
          value={filters.propertyType}
          onChange={(e) => set({ propertyType: e.target.value })}
        >
          <option value="">All types</option>
          {options.propertyTypes.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {options.buyerTypes.length > 0 && (
        <div className="filter-field">
          <label htmlFor="f-buyer">Buyer</label>
          <select
            id="f-buyer"
            value={filters.buyerType}
            onChange={(e) => set({ buyerType: e.target.value })}
          >
            <option value="">Anyone</option>
            {options.buyerTypes.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="filter-field">
        <label htmlFor="f-min">Min price</label>
        <select
          id="f-min"
          value={filters.minPrice}
          onChange={(e) => set({ minPrice: Number(e.target.value) })}
        >
          {[0, 50000, 100000, 200000, 300000, 500000, 1000000].map((p) => (
            <option key={p} value={p}>
              {p === 0 ? "Any" : `$${p.toLocaleString()}+`}
            </option>
          ))}
        </select>
      </div>

      <div className="filter-meta">
        <span className="filter-count">
          {resultCount.toLocaleString()} of {totalCount.toLocaleString()}
        </span>
        <button type="button" className="filter-reset" onClick={onReset}>
          Reset
        </button>
        <button type="button" className="filter-reset" onClick={copyLink}>
          {copied ? "Link copied" : "Copy link to this view"}
        </button>
        <button type="button" className="filter-reset" onClick={onDownload}>
          Download CSV
        </button>
      </div>
    </section>
  );
}
