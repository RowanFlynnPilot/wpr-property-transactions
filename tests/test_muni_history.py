"""Browser-free tests for the per-municipality median aggregation in
scraper/history.py (muni_price_lists + muni_median_rows)."""

from scraper.history import muni_median_rows, muni_price_lists
from scraper.models import PublishedRecord


def _rec(municipality: str, use: str, price: int) -> PublishedRecord:
    return PublishedRecord(
        county="Marathon",
        document_number="1",
        recorded_date="2026-06-15",
        document_type="Warranty deed",
        conveyance_type="Sale",
        municipality=municipality,
        property_type="Land and buildings/improvements",
        property_use=use,
        address="123 Main St",
        grantor="A",
        grantee="B",
        sale_price=price,
        acres=0.25,
    )


def test_price_lists_filter_to_single_family_and_sort():
    published = [
        _rec("Wausau, City of", "Single family", 250000),
        _rec("Wausau, City of", "Single family", 180000),
        _rec("Wausau, City of", "Commercial", 900000),
        _rec("Wausau, City of", "Multi-family", 400000),
        _rec("Weston, Village of", "Single family", 300000),
    ]
    lists = muni_price_lists(published, "Marathon")
    assert lists == {
        "Marathon|Wausau, City of": [180000, 250000],
        "Marathon|Weston, Village of": [300000],
    }


def test_median_rows_pool_across_months():
    monthly = {
        "2026-05": {"Marathon|Wausau, City of": [100000, 200000]},
        "2026-06": {"Marathon|Wausau, City of": [300000],
                    "Marathon|Bern, Town of": [150000]},
    }
    rows = muni_median_rows(["2026-05", "2026-06"], monthly)
    assert rows == [
        {"county": "Marathon", "municipality": "Bern, Town of",
         "median": 150000, "count": 1},
        {"county": "Marathon", "municipality": "Wausau, City of",
         "median": 200000, "count": 3},
    ]


def test_median_rows_respect_window():
    monthly = {
        "2025-01": {"Marathon|Wausau, City of": [999999]},  # outside window
        "2026-06": {"Marathon|Wausau, City of": [100000, 300000]},
    }
    rows = muni_median_rows(["2026-06"], monthly)
    assert rows == [
        {"county": "Marathon", "municipality": "Wausau, City of",
         "median": 200000, "count": 2},
    ]


def test_municipality_names_with_commas_round_trip():
    published = [_rec("Marathon City, Village of", "Single family", 210000)]
    lists = muni_price_lists(published, "Marathon")
    rows = muni_median_rows(["2026-06"], {"2026-06": lists})
    assert rows[0]["municipality"] == "Marathon City, Village of"
    assert rows[0]["county"] == "Marathon"


def test_write_checkpoints_all_three_files(tmp_path, monkeypatch):
    """_write runs after every pulled month, so an interrupted backfill resumes:
    only months actually pulled appear in muni_history.json (absence = pull it),
    and muni_medians.json stays the trailing-year slice."""
    import json
    from datetime import date
    from scraper import config, history

    monkeypatch.setattr(config, "HISTORY_OUTPUT_PATH", tmp_path / "price_history.json")
    monkeypatch.setattr(config, "MUNI_HISTORY_OUTPUT_PATH", tmp_path / "muni_history.json")
    monkeypatch.setattr(config, "MUNI_MEDIANS_OUTPUT_PATH", tmp_path / "muni_medians.json")
    months = history._month_keys(date(2026, 12, 14), 14)
    cell = {"median": 200000, "count": 60}
    price = {"2026-12": {g: {"Region": cell} for g in history.USE_GROUPS}}
    muni = {"2026-12": {"Marathon|Wausau, City of": [150000, 250000]},
            "2025-11": {"Marathon|Wausau, City of": [100000]}}
    history._write(date(2026, 12, 14), months, price, muni)

    ph = json.loads((tmp_path / "price_history.json").read_text(encoding="utf-8"))
    assert ph["months"] == months
    assert ph["series"]["All"]["Region"][-1] == 200000
    assert ph["series"]["All"]["Region"][0] is None and ph["counts"]["All"]["Region"][0] == 0

    mh = json.loads((tmp_path / "muni_history.json").read_text(encoding="utf-8"))
    assert mh["months"] == ["2025-11", "2026-12"]
    monkeypatch.setattr(config, "MUNI_HISTORY_OUTPUT_PATH", tmp_path / "muni_history.json")
    assert set(history._load_existing_muni()) == {"2025-11", "2026-12"}

    mm = json.loads((tmp_path / "muni_medians.json").read_text(encoding="utf-8"))
    assert mm["months"] == months[-12:]  # 2025-11 is outside the trailing year
    assert mm["municipalities"] == [
        {"county": "Marathon", "municipality": "Wausau, City of", "median": 200000, "count": 2}
    ]
