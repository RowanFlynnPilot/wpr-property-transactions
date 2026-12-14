// Chart palette — the one place JS-side colors live (CSS colors live in
// tokens.css). Teal is the WPR data accent shared across WPR widgets; amber
// highlights the selection against teal bars.
export const TEAL = "#3a867c";
export const TEAL_BRIGHT = "#4aaba7";
export const TEAL_DARK = "#2f6f66"; // selected map bubble / hover states
export const AMBER = "#c8922e";

// Map bubbles: fill by a community's median sale price. Fixed breaks (not
// quantiles) so the legend reads the same every week. Light -> dark = low -> high.
export const MAP_BREAKS = [100000, 200000, 300000, 400000];
export const MAP_RAMP = ["#e3f1d3", "#a9d8b8", "#5fb3a5", "#2f7f79", "#17494a"];
export const MAP_THIN = "#bdbdb8"; // too few sales for a typical price
export const INK = "#111111";

// Recharts chrome, matched to the white newspaper base.
export const GRID = "#e8e8e6"; // CartesianGrid lines
export const AXIS = "#a8a8a4"; // axis strokes / tick text
export const LABEL = "#55554f"; // in-chart value labels

// Donut palette — long enough for the DOR category breakdown (Single family,
// Commercial, Manufacturing, Agricultural, Undeveloped land, …). Cycles if a
// feed ever carries more slices.
export const DONUT_COLORS = [
  TEAL, AMBER, TEAL_BRIGHT, "#32373c", "#9ab8b1",
  "#a8643c", "#6b8f3a", "#7a6f9b", "#cfae6a", "#5b8c9e",
];

// Map time-lapse: the same light-to-dark ramp as the 30-day map, but continuous,
// so a community's colour deepens a little with every step instead of jumping
// between five bins. Stops sit at the middle of each bin.
export const MAP_LAPSE_STOPS = [
  [100000, MAP_RAMP[0]],
  [175000, MAP_RAMP[1]],
  [250000, MAP_RAMP[2]],
  [325000, MAP_RAMP[3]],
  [400000, MAP_RAMP[4]],
];
export const MAP_LAPSE_THIN = MAP_THIN; // too few sales for a typical price

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function lapseColor(price) {
  const s = MAP_LAPSE_STOPS;
  if (price <= s[0][0]) return s[0][1];
  for (let i = 1; i < s.length; i++) {
    if (price <= s[i][0]) {
      const t = (price - s[i - 1][0]) / (s[i][0] - s[i - 1][0]);
      const a = rgb(s[i - 1][1]);
      const b = rgb(s[i][1]);
      return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(",")})`;
    }
  }
  return s[s.length - 1][1];
}
