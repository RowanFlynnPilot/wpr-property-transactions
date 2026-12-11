"""Browser-free tests for scraper/summary.py and the buyer-type mapping."""

from datetime import date

from scraper.models import Transaction
from scraper.policy import apply_policy, buyer_type
from scraper.summary import market_mix, weekly_summary


def _tx(**over) -> Transaction:
    base = dict(
        county="Marathon", document_number="1", recorded_date="2026-12-02",
        document_type="Warranty deed", conveyance_type="Sale",
        municipality="Wausau, City of", parcel_id="x",
        property_type="Land and buildings/improvements", property_use="Single family",
        address="225 GRAND AVE", grantor="A", grantee="B", sale_price=200000, acres=0.2,
        grantee_type="Individual", financed=True, primary_residence=True,
    )
    base.update(over)
    return Transaction(**base)


def test_buyer_type_mapping():
    assert buyer_type("Individual") == "Individual"
    assert buyer_type("Limited liability company") == "Company"
    assert buyer_type("Corporation") == "Company"
    assert buyer_type("Revocable trust") == "Trust"
    assert buyer_type("Municipality") == "Government"
    assert buyer_type("") == "Other"


def test_published_record_carries_buyer_type_but_not_private_answers():
    rec = apply_policy([_tx(grantee_type="Limited liability company")])[0]
    assert rec.buyer_type == "Company"
    assert not hasattr(rec, "financed") and not hasattr(rec, "primary_residence")


def test_market_mix_counts_only_stated_answers():
    rows = [
        _tx(financed=False, primary_residence=False, grantee_type="Limited liability company"),
        _tx(financed=True),
        _tx(financed=None, primary_residence=None),
        _tx(property_use="Commercial", financed=False, county="Portage"),
    ]
    res = market_mix(rows)["Residential"]["Region"]
    assert res == {"sales": 3, "financing_known": 2, "cash": 1, "residence_known": 2,
                   "not_primary_residence": 1, "company_buyers": 1}
    assert market_mix(rows)["All"]["Portage"]["cash"] == 1


def test_weekly_summary_uses_last_seven_recorded_days():
    rows = [
        _tx(recorded_date="2026-12-04", sale_price=300000),
        _tx(recorded_date="2026-11-28", sale_price=100000),          # day 7 of the week
        _tx(recorded_date="2026-11-27", sale_price=999999),          # outside
        _tx(recorded_date="2026-12-01", sale_price=5000000, property_use="Commercial",
            address="1 MAIN ST"),
    ]
    s = weekly_summary(rows, generated_on=date(2026, 12, 6))
    assert (s["week_start"], s["week_end"], s["sales"]) == ("2026-11-28", "2026-12-04", 3)
    assert s["median_home_price"] == 200000 and s["home_sales"] == 2
    assert s["top_sales"][0]["sale_price"] == 5000000
    assert "3 property sales totaling $5,400,000" in s["text"]
    assert "Nov 28-Dec 4" in s["text"] and "1 Main St" in s["text"]
