// Google Analytics 4, on WPR's site property (the one wausaupilotandreview.com
// itself reports to — chosen by Rowan 2026-12-11). The tool is served from
// github.io, so its hits carry that hostname: filter by hostname in GA to
// separate the tool from the site, where the WordPress page view is counted too.
//
// Privacy rules for this file:
// - page_location is pinned to origin + path. The URL hash mirrors the filters,
//   including a reader's search text, and must never be sent.
// - Events carry only what was clicked (a tab, a county, a sponsor slot) — never
//   search text or a price a reader typed.
// - Nothing loads in local development, so previews don't pollute the reports.
export const ANALYTICS = {
  id: "G-CXWNY53DN1", // set to null to switch analytics off entirely
};

let loaded = false;

export function initAnalytics() {
  if (!ANALYTICS.id || loaded || import.meta.env.DEV) return;
  window.dataLayer = window.dataLayer || [];
  // gtag must push the real `arguments` object, not an array.
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
  window.gtag("js", new Date());
  window.gtag("config", ANALYTICS.id, {
    page_location: window.location.origin + window.location.pathname,
  });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${ANALYTICS.id}`;
  document.head.appendChild(script);
  loaded = true;
}

// GA4 event names are snake_case: "Sponsor Inquiry" -> "sponsor_inquiry".
export function track(name, props) {
  if (window.gtag) window.gtag("event", name.toLowerCase().replace(/\s+/g, "_"), props);
}
