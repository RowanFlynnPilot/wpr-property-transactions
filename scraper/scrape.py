"""Orchestration entry point. One responsibility: for each county, download the
report, parse it, collect, and write the static feed.

    python -m scraper.scrape
"""

import json
import tempfile
from datetime import date, timedelta
from pathlib import Path

from . import config
from .models import write_json
from .parse import parse_csv
from .policy import apply_policy, publishable
from .summary import market_mix, weekly_summary
from .tap import download_report


def run() -> None:
    today = date.today()
    start = today - timedelta(days=config.DATE_WINDOW_DAYS)
    raw = []

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        for county in config.COUNTIES:
            csv_path = download_report(county, start, today, tmp_dir)
            # None = the search matched no returns (valid, e.g. a very short window).
            rows = parse_csv(csv_path) if csv_path else []
            print(f"{county}: {len(rows)} returns scraped")
            raw.extend(rows)

    published = apply_policy(raw)
    print(f"{len(raw)} returns -> {len(published)} published "
          f"(sales >= ${config.MIN_SALE_PRICE})")
    eligible = publishable(raw)
    write_json(published, config.OUTPUT_PATH, generated_on=today,
               extra={"market_mix": market_mix(eligible)})
    config.WEEKLY_SUMMARY_PATH.write_text(
        json.dumps(weekly_summary(eligible, generated_on=today), indent=2), encoding="utf-8")
    print(f"Wrote {len(published)} transactions to {config.OUTPUT_PATH}")


if __name__ == "__main__":
    run()
