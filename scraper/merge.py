"""Split filings -> one sale. One responsibility: when co-owners each file their
own return for a share of the same parcel, DOR lists one sale as several rows,
each at a fraction of the price. Left alone that overcounts sales and drags
medians down (Harding, Oct 2026: two $175,000 lots filed as eight $43,750 sales).

Rows are merged only when ALL of these hold, so an ordinary sale of part of a
parcel is never touched:
  - DOR's "Part of Parcel Transferred" says less than 100%;
  - same county, municipality, recorded date and buyer;
  - same property address (or, where the return gives no address, the same
    parcel number). Address comes first because co-owners mistype parcel
    numbers: one of Harding's eight returns carried its neighbour's;
  - a price above zero.
The merged sale keeps the first row's details, sums the prices, and names the
first seller "and N others".
"""

import re
from dataclasses import replace

from .models import Transaction


def _words(text: str) -> str:
    return " ".join(re.sub(r"[^A-Z0-9 ]", " ", text.upper()).split())


def _buyer_key(name: str) -> str:
    """Co-owners' returns spell one buyer several ways ('A AND B', 'A & B',
    'A $& B'); compare on the words alone."""
    return " ".join(w for w in _words(name).split() if w != "AND")


def merge_split_filings(transactions: list[Transaction]) -> list[Transaction]:
    groups: dict[tuple, list[Transaction]] = {}
    out: list[Transaction | tuple] = []
    for t in transactions:
        place = _words(t.address) or t.parcel_id
        if not (t.partial_parcel and place and t.sale_price > 0):
            out.append(t)
            continue
        key = (t.county, t.municipality, t.recorded_date, place, _buyer_key(t.grantee))
        if key not in groups:
            groups[key] = []
            out.append(key)  # holds the sale's place in the original order
        groups[key].append(t)

    merged: list[Transaction] = []
    for item in out:
        if isinstance(item, Transaction):
            merged.append(item)
            continue
        rows = groups[item]
        first = rows[0]
        if len(rows) == 1:
            merged.append(first)
            continue
        sellers = list(dict.fromkeys(r.grantor for r in rows))
        others = len(sellers) - 1
        merged.append(replace(
            first,
            sale_price=sum(r.sale_price for r in rows),
            # Each return states the whole lot's acreage, not the share's.
            acres=max(r.acres for r in rows),
            grantor=first.grantor if not others else
            f"{first.grantor} and {others} other{'s' if others > 1 else ''}",
            financed=True if any(r.financed for r in rows) else first.financed,
        ))
    return merged
