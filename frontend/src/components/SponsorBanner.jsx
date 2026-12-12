import { useState } from "react";
import { SPONSOR, SPONSOR_CONTACT } from "../lib/sponsor.js";
import { track } from "../lib/analytics.js";

// Shown in a vacant slot: tells a prospect the placement exists and how to ask.
// Dashed, so it reads as a space waiting to be filled.
function SponsorUpsell({ slot }) {
  const [copied, setCopied] = useState(false);
  const subject = encodeURIComponent("Sponsoring the Property Transactions page");
  // A desktop with no mail app does nothing on a mailto: link, so the address is
  // also copied (where the browser allows it; an embedded frame may refuse).
  const copy = () => {
    track("Sponsor Inquiry", { slot });
    navigator.clipboard
      ?.writeText(SPONSOR_CONTACT)
      .then(() => setCopied(true))
      .catch(() => {});
  };
  return (
    <aside className="sponsor-upsell" aria-label="Sponsorship available">
      <div className="su-copy">
        <span className="su-eyebrow">Sponsorship available</span>
        <p className="su-line">Your business here, beside every property sale recorded in six central Wisconsin counties.</p>
      </div>
      <div className="su-action">
        <a className="su-btn" href={`mailto:${SPONSOR_CONTACT}?subject=${subject}`} onClick={copy}>
          Book this placement <span aria-hidden="true">→</span>
        </a>
        <span className="su-email" aria-live="polite">
          {copied ? "✓ Address copied" : SPONSOR_CONTACT}
        </span>
      </div>
    </aside>
  );
}

// Full-width sponsor banner card — placed at structural breakpoints (top, above
// the charts, above the table) for prominent, ad-style presence. Links to the
// sponsor. No-op without a sponsor.
// `upsell`: with no sponsor, show the "Sponsorship available" card instead of
// nothing. Only the in-tab positions pass it, so a reader sees one at a time and
// the top of the page stays clear.
export default function SponsorBanner({ label = "Presented by", cta = "Learn More", upsell = false, slot }) {
  if (!SPONSOR.name) return upsell ? <SponsorUpsell slot={slot} /> : null;

  const inner = (
    <>
      <span className="sb-left">
        <span className="sb-eyebrow">{label}</span>
        {SPONSOR.logo ? (
          <img className="sb-logo" src={SPONSOR.logo} alt={SPONSOR.name} />
        ) : (
          <span className="sb-name">{SPONSOR.name}</span>
        )}
      </span>
      {SPONSOR.url && (
        <span className="sb-cta">
          {cta}
          <span className="sb-cta-arrow" aria-hidden="true">→</span>
        </span>
      )}
    </>
  );

  return SPONSOR.url ? (
    <a
      className="sponsor-banner"
      href={SPONSOR.url}
      target="_blank"
      rel="noopener noreferrer sponsored"
      onClick={() => track("Sponsor Click", { placement: slot })}
      aria-label={`${label} ${SPONSOR.name}`}
    >
      {inner}
    </a>
  ) : (
    <aside className="sponsor-banner" aria-label={`${label} ${SPONSOR.name}`}>
      {inner}
    </aside>
  );
}
