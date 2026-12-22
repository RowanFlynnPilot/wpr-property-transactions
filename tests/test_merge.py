"""Split filings are merged into one sale (scraper/merge.py)."""

from scraper.merge import merge_split_filings, _buyer_key
from tests.test_policy import _txn


def _share(**over):
    base = dict(partial_parcel=True, parcel_id="008-3206-323-9967", property_type="Land only",
                address="Edwards Drive", sale_price=43800, acres=1.97, recorded_date="2026-10-16")
    base.update(over)
    return _txn(**base)


class TestMergeSplitFilings:
    def test_four_co_owners_become_one_sale(self):
        rows = [
            _share(document_number="1", grantor="CUSTY TRUST", grantee="CUNNINGHAM, STEPHEN J AND TARAH D"),
            _share(document_number="2", grantor="SAZAMA TRUST", grantee="CUNNINGHAM, STEPHEN J & TARAH D"),
            _share(document_number="3", grantor="ANDRESS TRUST", grantee="CUNNINGHAM, STEPHEN J $& TARAH D", sale_price=43700),
            _share(document_number="4", grantor="HOGAN TRUST", grantee="CUNNINGHAM, STEPHEN J & TARAH D", sale_price=43700),
        ]
        [sale] = merge_split_filings(rows)
        assert sale.sale_price == 175000
        assert sale.acres == 1.97
        assert sale.document_number == "1"
        assert sale.grantor == "CUSTY TRUST and 3 others"

    def test_different_buyers_or_parcels_stay_apart(self):
        rows = [
            _share(document_number="1", grantee="A, B"),
            _share(document_number="2", grantee="C, D"),
            _share(document_number="3", grantee="A, B", address="Other Road"),
        ]
        assert len(merge_split_filings(rows)) == 3

    def test_a_mistyped_parcel_number_still_merges_on_address(self):
        rows = [_share(document_number="1"), _share(document_number="2", parcel_id="008-3206-323-9966")]
        [sale] = merge_split_filings(rows)
        assert sale.sale_price == 87600

    def test_without_an_address_the_parcel_number_decides(self):
        rows = [
            _share(document_number="1", address=""),
            _share(document_number="2", address=""),
            _share(document_number="3", address="", parcel_id="other"),
        ]
        assert [t.sale_price for t in merge_split_filings(rows)] == [87600, 43800]

    def test_whole_parcel_sales_are_never_merged(self):
        rows = [_share(document_number="1", partial_parcel=False), _share(document_number="2", partial_parcel=False)]
        assert len(merge_split_filings(rows)) == 2

    def test_a_single_part_parcel_sale_is_untouched(self):
        row = _share()
        assert merge_split_filings([row]) == [row]

    def test_order_is_kept(self):
        a, b = _txn(document_number="a"), _txn(document_number="b")
        rows = [a, _share(document_number="1"), b, _share(document_number="2")]
        assert [t.document_number for t in merge_split_filings(rows)] == ["a", "1", "b"]

    def test_buyer_key_ignores_spelling_of_and(self):
        assert _buyer_key("ROE, A AND B") == _buyer_key("ROE, A $& B") == _buyer_key("Roe, A & B")
