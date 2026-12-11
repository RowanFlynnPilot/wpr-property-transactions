import ChartDataTable from "./ChartDataTable.jsx";

// Who bought: each county's sales split by buyer type (DOR "Grantee Type",
// published per record as buyer_type). One 100% bar per county plus the region.
const TYPES = ["Individual", "Company", "Trust", "Government", "Other"];
const MIN_SALES = 10; // below this a percentage split is noise

function tally(rows) {
  const n = Object.fromEntries(TYPES.map((t) => [t, 0]));
  for (const r of rows) n[TYPES.includes(r.buyer_type) ? r.buyer_type : "Other"] += 1;
  return n;
}
const pct = (n, total) => Math.round((n / total) * 100);

export default function BuyerMix({ records, selectedCounty, use }) {
  if (!records.some((r) => r.buyer_type)) return null;
  const counties = [...new Set(records.map((r) => r.county))].sort();
  const rows = [
    { name: "6-County Region", rows: records },
    ...counties.map((c) => ({ name: c, county: c, rows: records.filter((r) => r.county === c) })),
  ].map((g) => ({ ...g, total: g.rows.length, n: tally(g.rows) }));
  const used = TYPES.filter((t) => rows[0].n[t] > 0);
  const what = use === "Overall" ? "sales" : `${use.toLowerCase()} sales`;

  return (
    <section className="buyers" aria-label="Who is buying">
      <h2>Who’s buying · last 30 days</h2>
      <p className="mix-scope">Share of {what} by type of buyer, in each county</p>
      <div className="buyers-key" aria-hidden="true">
        {used.map((t) => (
          <span key={t} className={`b-${t.toLowerCase()}`}>
            {t === "Company" ? "Company (LLC, corporation)" : t}
          </span>
        ))}
      </div>
      <div className="buyers-rows" aria-hidden="true">
        {rows.map((g) => (
          <div key={g.name} className={`buyers-row${g.county && g.county === selectedCounty ? " on" : ""}${g.county ? "" : " region"}`}>
            <span className="buyers-name">{g.name}</span>
            {g.total >= MIN_SALES ? (
              <span className="buyers-bar">
                {used.map((t) =>
                  g.n[t] ? (
                    <span
                      key={t}
                      className={`b-${t.toLowerCase()}`}
                      style={{ flexGrow: g.n[t] }}
                      title={`${t}: ${g.n[t]} of ${g.total} (${pct(g.n[t], g.total)}%)`}
                    >
                      {pct(g.n[t], g.total) >= 9 ? `${pct(g.n[t], g.total)}%` : ""}
                    </span>
                  ) : null
                )}
              </span>
            ) : (
              <span className="buyers-thin">Too few sales to split</span>
            )}
            <span className="buyers-total">{g.total.toLocaleString()}</span>
          </div>
        ))}
      </div>
      <ChartDataTable
        caption={`Share of ${what} by type of buyer, last 30 days`}
        rows={rows}
        columns={[
          { label: "Area", value: (g) => (g.county ? `${g.name} County` : g.name) },
          { label: "Sales", value: (g) => g.total },
          ...used.map((t) => ({
            label: t,
            value: (g) => (g.total ? `${g.n[t]} (${pct(g.n[t], g.total)}%)` : "0"),
          })),
        ]}
      />
    </section>
  );
}
