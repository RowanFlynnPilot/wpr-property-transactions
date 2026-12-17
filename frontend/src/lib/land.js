// Price per acre is only meaningful for bare land of some size: a quarter-acre
// house lot at "$400,000 an acre" says nothing about land prices. One rule, used
// by the Market tab's land table and the per-acre line in the sales list.
export const MIN_LAND_ACRES = 1;

export const isAcreage = (r) => r.property_type === "Land only" && r.acres >= MIN_LAND_ACRES;

export const perAcre = (r) => (isAcreage(r) ? Math.round(r.sale_price / r.acres) : null);

export const acresText = (a) =>
  a.toLocaleString("en-US", { maximumFractionDigits: a < 10 ? 1 : 0 });

export const acresLabel = (a) => `${acresText(a)} ${acresText(a) === "1" ? "acre" : "acres"}`;
