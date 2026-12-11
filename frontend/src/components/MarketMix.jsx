import { median, money } from "../lib/format.js";

// Below this many sales a percentage is noise, so the tile says so instead.
const MIN_SALES = 10;
const MIN_LAND_SALES = 5;

const pct = (n, d) => `${Math.round((n / d) * 100)}%`;

function Tile({ value, label, basis }) {
  return (
    <div className="mix-tile">
      <div className="mix-value">{value ?? "—"}</div>
      <div className="mix-label">{label}</div>
      <div className="mix-basis">{value == null ? "Not enough sales to say" : basis}</div>
    </div>
  );
}

// How property was bought over the last 30 days: cash vs. financed, company
// buyers, and non-owner-occupied purchases — plus land price per acre. The first
// three come from `market_mix`, counts the scraper aggregates from DOR answers
// that are never published per sale; the land figure is computed from `records`.
export default function MarketMix({ mix, records, scopeName, use }) {
  if (!mix) return null;
  const land = records.filter((r) => r.property_type === "Land only" && r.acres > 0);
  const perAcre = land.length >= MIN_LAND_SALES ? median(land.map((r) => r.sale_price / r.acres)) : null;
  const what = use === "Overall" ? "sales" : `${use.toLowerCase()} sales`;

  return (
    <section className="mix" aria-label="How property was bought">
      <h2>How property was bought · last 30 days</h2>
      <p className="mix-scope">
        {scopeName} · {mix.sales.toLocaleString()} {what}
      </p>
      <div className="mix-grid">
        <Tile
          value={mix.financing_known >= MIN_SALES ? pct(mix.cash, mix.financing_known) : null}
          label="paid without a loan"
          basis={`${mix.cash} of ${mix.financing_known} ${what}`}
        />
        <Tile
          value={mix.sales >= MIN_SALES ? pct(mix.company_buyers, mix.sales) : null}
          label="bought by a company"
          basis={`${mix.company_buyers} of ${mix.sales} — LLCs, corporations, partnerships`}
        />
        <Tile
          value={mix.residence_known >= MIN_SALES ? pct(mix.not_primary_residence, mix.residence_known) : null}
          label="not the buyer’s main home"
          basis={`${mix.not_primary_residence} of ${mix.residence_known} that answered`}
        />
        <Tile
          value={perAcre == null ? null : money(Math.round(perAcre))}
          label="median land price per acre"
          basis={`${land.length} land-only sales in the current filter`}
        />
      </div>
      <p className="mix-foot">
        From answers buyers give the state on each transfer return. Shown only as
        totals; no individual sale’s financing or occupancy is published.
      </p>
    </section>
  );
}
