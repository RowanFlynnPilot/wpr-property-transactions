// Sponsor configuration. Set `name` (and optionally `url`/`logo`) and it
// propagates everywhere — the three banner cards, the "Sponsored by" tag on
// Biggest Deals, and the share image. With `name` empty, every sponsor surface
// renders nothing.
//
// Vacant since 2026-10: Wimmer Real Estate did not renew.
export const SPONSOR = {
  name: "",
  url: "",
  logo: "",
};

// Where a prospective sponsor writes. While the slot is vacant, the in-tab
// banner positions show a "Sponsorship available" card pointing here
// (SponsorBanner `upsell`). One address across WPR's tools - don't vary it.
export const SPONSOR_CONTACT = "chris.weber@wausaupilotandreview.com";
