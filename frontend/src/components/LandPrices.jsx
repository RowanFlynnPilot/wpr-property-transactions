import { money, median } from "../lib/format.js";
import { isAcreage, acresText, MIN_LAND_ACRES } from "../lib/land.js";

// What land is selling for: bare-land sales of an acre or more, grouped by the
// state's use class, with the median price per acre. Every figure is in the
// visible table, so there is no separate data table.
const MIN_SALES = 3; // a median of one or two sales is not a typical price

export default function LandPrices({ records, scopeName }) {
  const land = records.filter(isAcreage);
  if (land.length < MIN_SALES) return null;
  const by = new Map();
  for (const r of land) {
    const g = by.get(r.property_use) ?? { use: r.property_use, count: 0, acres: 0, rates: [] };
    g.count += 1;
    g.acres += r.acres;
    g.rates.push(r.sale_price / r.acres);
    by.set(r.property_use, g);
  }
  const rows = [...by.values()]
    .map((g) => ({ ...g, rate: g.count >= MIN_SALES ? Math.round(median(g.rates)) : null }))
    .sort((a, b) => b.count - a.count);
  const max = Math.max(...rows.map((g) => g.rate ?? 0));
  const all = Math.round(median(land.map((r) => r.sale_price / r.acres)));
  const acres = land.reduce((s, r) => s + r.acres, 0);

  return (
    <section className="land" aria-label="Land prices per acre">
      <h2>What land is selling for · last 30 days</h2>
      <p className="mix-scope">
        {land.length} sales of bare land of {MIN_LAND_ACRES} acre or more in {scopeName}: {acresText(acres)} acres,
        median {money(all)} an acre
      </p>
      <table className="land-table">
        <thead>
          <tr>
            <th scope="col">Type of land</th>
            <th scope="col" className="num">Sales</th>
            <th scope="col" className="num">Acres sold</th>
            <th scope="col" className="num">Median per acre</th>
            <th scope="col" aria-hidden="true" />
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.use}>
              <th scope="row">{g.use === "Single family" ? "Residential lots" : g.use}</th>
              <td className="num">{g.count}</td>
              <td className="num">{acresText(g.acres)}</td>
              <td className="num land-rate">{g.rate == null ? "Too few sales" : money(g.rate)}</td>
              <td className="land-bar" aria-hidden="true">
                {g.rate != null && <i style={{ width: `${(g.rate / max) * 100}%` }} />}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="land-note">
        Land sold without buildings, as classed on the state transfer return. A median needs {MIN_SALES} sales.
      </p>
    </section>
  );
}
