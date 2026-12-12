// Opt-in, cookieless Plausible — the same setup as wpr-badgers-hockey. No
// external script loads, and nothing is recorded, until ANALYTICS.domain is set
// to the site registered in Plausible. The events below are already wired, so
// turning it on is that one line.
//
// Events carry only what was clicked (a tab, a county, a sponsor slot) — never
// a reader's search text or a price they typed.
export const ANALYTICS = {
  domain: null, // e.g. "rowanflynnpilot.github.io/wpr-property-transactions"
  src: "https://plausible.io/js/script.js",
};

let loaded = false;

export function initAnalytics() {
  if (!ANALYTICS.domain || loaded) return;
  const script = document.createElement("script");
  script.defer = true;
  script.src = ANALYTICS.src;
  script.dataset.domain = ANALYTICS.domain;
  document.head.appendChild(script);
  loaded = true;
}

export function track(name, props) {
  if (window.plausible) window.plausible(name, props ? { props } : undefined);
}
