// Sponsor configuration. Set `name` (and optionally `url`/`logo`) and it
// propagates everywhere — the three banner cards, the "Sponsored by" tag on
// Biggest Deals, and the share image. With `name` empty, every sponsor surface
// renders nothing.
// The logo is a file, not a data URI: this module is in the first-paint chunk
// and a 30 KB logo inlined here would ship to every reader before anything else.
import sponsorLogo from "../assets/sponsors/community-first-bank.svg";

export const SPONSOR = {
  name: "Community First Bank",
  url: "https://www.cfbank.com/",
  logo: sponsorLogo,
};

// Where a prospective sponsor writes. While the slot is vacant, the in-tab
// banner positions show a "Sponsorship available" card pointing here
// (SponsorBanner `upsell`). One address across WPR's tools - don't vary it.
export const SPONSOR_CONTACT = "weber.chris@wausaupilotandreview.com";
