// Filters, sort and the open tab live in the URL hash, so a view can be linked:
// "Wausau, this week" from a story or the newsletter. Only non-default values
// are written, so the plain URL stays the plain view.
//
// Inside the WordPress iframe this is the frame's own URL (the reader's address
// bar doesn't change), so "Copy link" hands out a link to the standalone tool.

const KEYS = {
  use: "use",
  week: "week",
  day: "day",
  county: "county",
  municipality: "community",
  propertyType: "type",
  buyerType: "buyer",
  minPrice: "min",
  query: "q",
};

export function readUrlState(emptyFilters, defaultSort, tabIds) {
  const p = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const filters = { ...emptyFilters };
  for (const [field, key] of Object.entries(KEYS)) {
    if (!p.has(key)) continue;
    filters[field] = field === "minPrice" ? Number(p.get(key)) || 0 : p.get(key);
  }
  const [key, dir] = (p.get("sort") || "").split(".");
  const sort = key && (dir === "asc" || dir === "desc") ? { key, dir } : defaultSort;
  const tab = tabIds.includes(p.get("tab")) ? p.get("tab") : tabIds[0];
  return { filters, sort, tab };
}

export function writeUrlState({ filters, sort, tab }, emptyFilters, defaultSort, tabIds) {
  const p = new URLSearchParams();
  if (tab !== tabIds[0]) p.set("tab", tab);
  for (const [field, key] of Object.entries(KEYS)) {
    if (filters[field] !== emptyFilters[field]) p.set(key, filters[field]);
  }
  if (sort.key !== defaultSort.key || sort.dir !== defaultSort.dir) p.set("sort", `${sort.key}.${sort.dir}`);
  const hash = p.toString();
  const url = window.location.pathname + window.location.search + (hash ? `#${hash}` : "");
  window.history.replaceState(null, "", url);
}
