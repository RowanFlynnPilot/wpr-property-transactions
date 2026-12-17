import { money } from "../lib/format.js";

// Who sold or bought more than once: names already in the sales list, counted.
// A click searches the list for that name.
const MIN_DEALS = 2;
const TOP = 6;

function rank(records, key) {
  const by = new Map();
  for (const r of records) {
    const name = r[key];
    if (!name) continue;
    const g = by.get(name) ?? { name, count: 0, total: 0 };
    g.count += 1;
    g.total += r.sale_price;
    by.set(name, g);
  }
  return [...by.values()]
    .filter((g) => g.count >= MIN_DEALS)
    .sort((a, b) => b.count - a.count || b.total - a.total)
    .slice(0, TOP);
}

function List({ title, verb, rows, onSelect }) {
  return (
    <div className="repeat-col">
      <h3>{title}</h3>
      {rows.length ? (
        <ol>
          {rows.map((g) => (
            <li key={g.name}>
              <button type="button" onClick={() => onSelect(g.name)} aria-label={`${g.name}: ${verb} ${g.count} properties for ${money(g.total)}. Show these sales`}>
                <span className="repeat-name">{g.name}</span>
                <span className="repeat-count">{g.count}</span>
                <span className="repeat-total">{money(g.total)}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="repeat-none">No one {verb} more than one property.</p>
      )}
    </div>
  );
}

export default function RepeatParties({ records, scopeName, onSelect }) {
  const sellers = rank(records, "grantor");
  const buyers = rank(records, "grantee");
  if (!sellers.length && !buyers.length) return null;
  return (
    <section className="repeat" aria-label="Repeat sellers and buyers">
      <h2>Repeat sellers and buyers · last 30 days</h2>
      <p className="mix-scope">
        Names on more than one recorded sale in {scopeName}, with the number of sales and their combined price.
        Click a name to see its sales.
      </p>
      <div className="repeat-grid">
        <List title="Sold most often" verb="sold" rows={sellers} onSelect={onSelect} />
        <List title="Bought most often" verb="bought" rows={buyers} onSelect={onSelect} />
      </div>
    </section>
  );
}
