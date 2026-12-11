import { useMemo } from "react";
import PriceStrip from "./PriceStrip.jsx";
import { moneyCompact } from "../lib/format.js";
import { matchesUse } from "../lib/use.js";

// "Where does a price fall?" — the last 30 days of sales in the current county
// and use selection, as one dot per sale, with a box to compare any price.
export default function PriceFall({ records, selectedCounty, use }) {
  const prices = useMemo(
    () =>
      records
        .filter((r) => (!selectedCounty || r.county === selectedCounty) && matchesUse(r, use))
        .map((r) => r.sale_price)
        .sort((a, b) => a - b),
    [records, selectedCounty, use]
  );
  if (!prices.length) return null;
  const q = (p) => prices[Math.min(prices.length - 1, Math.floor(p * prices.length))];
  const [p25, p50, p75] = [q(0.25), q(0.5), q(0.75)];
  const useWord = use === "Overall" ? "" : `${use.toLowerCase()} `;

  return (
    <section className="pricefall" aria-label="Where does a price fall">
      <h2>Where does a price fall? · last 30 days</h2>
      <p className="mix-scope">
        Half of all {useWord}sales {selectedCounty ? `in ${selectedCounty} County` : "across the six counties"} fell
        between <strong>{moneyCompact(p25)}</strong> and <strong>{moneyCompact(p75)}</strong> · median{" "}
        {moneyCompact(p50)}
      </p>
      <div className="pricefall-card">
        <PriceStrip
          prices={prices}
          p25={p25}
          p50={p50}
          p75={p75}
          what={`${useWord}sales recorded ${
            selectedCounty ? `in ${selectedCounty} County` : "across the six counties"
          } in the last 30 days`}
        />
      </div>
    </section>
  );
}
