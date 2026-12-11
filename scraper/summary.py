"""Aggregates published alongside the feed. One responsibility: turn the
publishable transactions into (a) the market mix — how homes were bought — and
(b) the weekly summary the newsletter can drop in.

The market mix uses two DOR answers that are deliberately NOT published per
record: whether the purchase was financed and whether it is the buyer's primary
residence. Only counts leave this module, so no individual's financing or
occupancy is exposed. Pure functions; unit-tested browser-free.
"""

import statistics
from datetime import date, timedelta

from . import config
from .history import USE_GROUPS, _in_group
from .models import Transaction
from .policy import _clean_address, buyer_type


def _mix(rows: list[Transaction]) -> dict:
    fin = [t for t in rows if t.financed is not None]
    res = [t for t in rows if t.primary_residence is not None]
    return {
        "sales": len(rows),
        "financing_known": len(fin),
        "cash": sum(1 for t in fin if not t.financed),
        "residence_known": len(res),
        "not_primary_residence": sum(1 for t in res if not t.primary_residence),
        "company_buyers": sum(1 for t in rows if buyer_type(t.grantee_type) == "Company"),
    }


def market_mix(rows: list[Transaction]) -> dict:
    """{use group: {"Region" | county: counts}} over the feed window."""
    out: dict[str, dict] = {}
    for g in USE_GROUPS:
        in_g = [t for t in rows if _in_group(t.property_use, g)]
        out[g] = {"Region": _mix(in_g)}
        for county in config.COUNTIES:
            out[g][county] = _mix([t for t in in_g if t.county == county])
    return out


def weekly_summary(rows: list[Transaction], *, generated_on: date) -> dict:
    """The most recent seven recorded days in the feed, as numbers plus a short
    ready-to-run paragraph. Anchored on the newest recorded date, not today, so
    DOR's posting lag does not leave the week half empty."""
    newest = date.fromisoformat(max(t.recorded_date for t in rows))
    start = newest - timedelta(days=6)
    week = [t for t in rows if t.recorded_date >= start.isoformat()]
    homes = [t for t in week if _in_group(t.property_use, "Residential")]
    prices = [t.sale_price for t in week]
    home_median = int(statistics.median(t.sale_price for t in homes)) if homes else None

    by_muni: dict[tuple[str, str], int] = {}
    for t in week:
        by_muni[(t.municipality, t.county)] = by_muni.get((t.municipality, t.county), 0) + 1
    (top_muni, top_county), top_n = max(by_muni.items(), key=lambda kv: kv[1])

    top = sorted(week, key=lambda t: -t.sale_price)[:5]
    span = f"{start:%b} {start.day}-{newest:%b} {newest.day}".replace(f"-{start:%b} ", "-")
    text = (
        f"{len(week)} property sales totaling ${sum(prices):,} were recorded across "
        f"the six-county region {span}."
        + (f" The median single-family home sold for ${home_median:,}." if home_median else "")
        + f" The largest sale was ${top[0].sale_price:,} for {_clean_address(top[0].address)} "
        f"in {top[0].municipality.split(',')[0]}."
    )
    return {
        "generated_on": generated_on.isoformat(),
        "week_start": start.isoformat(),
        "week_end": newest.isoformat(),
        "sales": len(week),
        "total_volume": sum(prices),
        "median_home_price": home_median,
        "home_sales": len(homes),
        "by_county": {c: sum(1 for t in week if t.county == c) for c in config.COUNTIES},
        "most_active_community": {"municipality": top_muni, "county": top_county, "sales": top_n},
        "top_sales": [
            {
                "address": _clean_address(t.address),
                "municipality": t.municipality,
                "county": t.county,
                "property_use": t.property_use,
                "sale_price": t.sale_price,
                "recorded_date": t.recorded_date,
            }
            for t in top
        ],
        "text": text,
        "url": "https://wausaupilotandreview.com/property-transactions/",
    }
