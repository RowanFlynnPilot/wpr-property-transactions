// Download the given records as a CSV file (the current filtered view).
const COLUMNS = [
  ["Recorded", "recorded_date"],
  ["County", "county"],
  ["Community", "municipality"],
  ["Address", "address"],
  ["Property use", "property_use"],
  ["Property type", "property_type"],
  ["Acres", "acres"],
  ["Seller", "grantor"],
  ["Buyer", "grantee"],
  ["Buyer type", "buyer_type"],
  ["Sale price", "sale_price"],
];

// Quote every text cell; prefix a leading = + - @ so a spreadsheet never runs a
// name or address as a formula.
function cell(v) {
  if (typeof v === "number") return String(v);
  const s = String(v ?? "");
  return `"${(/^[=+\-@]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
}

export function downloadCsv(records, filename) {
  const lines = [COLUMNS.map(([h]) => cell(h)).join(",")];
  for (const r of records) lines.push(COLUMNS.map(([, k]) => cell(r[k])).join(","));
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
