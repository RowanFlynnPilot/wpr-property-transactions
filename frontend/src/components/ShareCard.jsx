import { useRef, useState, useMemo } from "react";
import Sparkline from "./Sparkline.jsx";
import { WPR_LOGO, WPR_MARK } from "../lib/wpr-logo.js";
import { SPONSOR } from "../lib/sponsor.js";
import { money, fmtPct, monthLong } from "../lib/format.js";
import { TEAL } from "../lib/palette.js";
import { track } from "../lib/analytics.js";
import { latestCompleteIndex, yoyChange } from "../lib/history.js";

// A co-branded, downloadable headline card — the "share image". Built from the
// same history data; carries the WPR wordmark and the sponsor slot, so every share
// travels with the brand.
export default function ShareCard({ history, selectedCounty, useGroup = "All", use = "Overall" }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);

  const data = useMemo(() => {
    if (!history) return null;
    const geoKey = selectedCounty || "Region";
    const med = history.series[useGroup]?.[geoKey] ?? [];
    // Latest COMPLETE month — a partial month's median is too thin to put on an
    // image people will screenshot and share.
    const last = latestCompleteIndex(history.months, med);
    if (last < 0) return null;
    return {
      scopeName: selectedCounty ? `${selectedCounty} County` : "6-County Region",
      useWord: use === "Overall" ? "" : `${use.toLowerCase()} `,
      med,
      medianNow: med[last],
      yoy: yoyChange(history, useGroup, geoKey, last),
      month: monthLong(history.months[last]),
      slug: `${(use === "Overall" ? "all" : use.toLowerCase())}-${(selectedCounty || "region").toLowerCase()}`,
    };
  }, [history, selectedCounty, useGroup, use]);

  if (!data) return null;

  const download = async () => {
    if (!ref.current) return;
    track("Share Image");
    setBusy(true);
    try {
      // skipFonts: the page's web fonts are already loaded, so the rasterized
      // image still uses them — and it avoids html-to-image choking on Google
      // Fonts' cross-origin stylesheet (its cssRules can't be read).
      // Loaded on click: only readers who download an image need it.
      const { toPng } = await import("html-to-image");
      const url = await toPng(ref.current, {
        pixelRatio: 2,
        cacheBust: true,
        backgroundColor: "#ffffff",
        skipFonts: true,
      });
      const a = document.createElement("a");
      a.href = url;
      a.download = `wpr-home-prices-${data.slug}.png`;
      a.click();
    } catch (e) {
      console.error("share image export failed", e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="share" aria-label="Share this report">
      <div className="share-head">
        <h2>Share this report</h2>
        <button className="share-btn" onClick={download} disabled={busy}>
          {busy ? "Preparing…" : "⤓ Download share image"}
        </button>
      </div>

      <div className="share-card" ref={ref}>
        <div className="share-card-top">
          <span className="share-brand">
            <img className="share-mark" src={WPR_MARK} alt="" />
            <img className="share-logo" src={WPR_LOGO} alt="Wausau Pilot & Review" />
          </span>
          <span className="share-tag">HOME PRICE REPORT</span>
        </div>
        <div className="share-scope">{data.scopeName}</div>
        <div className="share-month">{data.month}</div>
        <div className="share-median">{money(data.medianNow)}</div>
        <div className="share-sublabel">
          {data.useWord}median sale price
          {data.yoy != null && (
            <>
              {" · "}
              <span className={data.yoy >= 0 ? "up" : "down"}>{fmtPct(data.yoy)} year over year</span>
            </>
          )}
        </div>
        <div className="share-spark">
          <Sparkline values={data.med} color={TEAL} width={420} height={60} />
        </div>
        <div className="share-foot">
          <span>wausaupilotandreview.com</span>
          {SPONSOR.name && (
            <span className="share-sponsor">
              Presented by{" "}
              {/* A logo carries the name itself; printing both read as a stutter. */}
              {SPONSOR.logo ? (
                <img className="share-sponsor-logo" src={SPONSOR.logo} alt={SPONSOR.name} />
              ) : (
                <span>{SPONSOR.name}</span>
              )}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
