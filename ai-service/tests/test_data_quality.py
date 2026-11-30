"""Store-local time handling and anomaly exclusion (pure helpers)."""
import unittest

import pandas as pd

from app.ml import data_quality as dq


class StoreLocalTimeTests(unittest.TestCase):
    def test_utc_instant_moves_to_the_next_local_day_in_karachi(self):
        # 2026-10-01 20:30 UTC is 01:30 on 2026-10-02 in Pakistan (UTC+5)
        local = dq.to_store_local(["2026-10-01 20:30:00"], "Asia/Karachi")
        self.assertEqual(local.iloc[0], pd.Timestamp("2026-10-02 01:30:00"))

    def test_utc_is_the_default_and_unknown_zones_fall_back_to_utc(self):
        self.assertEqual(dq.to_store_local(["2026-10-01 20:30:00"], None).iloc[0], pd.Timestamp("2026-10-01 20:30:00"))
        self.assertEqual(dq.to_store_local(["2026-10-01 20:30:00"], "Not/AZone").iloc[0], pd.Timestamp("2026-10-01 20:30:00"))

    def test_dst_is_respected(self):
        winter = dq.to_store_local(["2026-01-15 12:00:00"], "America/New_York").iloc[0]
        summer = dq.to_store_local(["2026-07-15 12:00:00"], "America/New_York").iloc[0]
        self.assertEqual(winter.hour, 7)
        self.assertEqual(summer.hour, 8)

    def test_date_only_values_have_no_time_of_day(self):
        local = pd.Series(pd.to_datetime(["2026-10-01 00:00:00", "2026-10-01 12:00:00", "2026-10-01 14:35:10"]))
        self.assertEqual(dq.has_time_of_day(local).tolist(), [False, False, True])


class FilterExcludedTests(unittest.TestCase):
    def test_removes_flagged_sales_and_reports_the_amount(self):
        df = pd.DataFrame({"sale_id": ["a", "b", "c"], "y": [100.0, 9_000_000.0, 50.0]})
        clean, info = dq.filter_excluded(df, "sale_id", {"b"}, amount_col="y")
        self.assertEqual(clean["sale_id"].tolist(), ["a", "c"])
        self.assertEqual(info, {"excludedCount": 1, "excludedAmount": 9_000_000.0})

    def test_nothing_to_exclude(self):
        df = pd.DataFrame({"sale_id": ["a"], "y": [1.0]})
        clean, info = dq.filter_excluded(df, "sale_id", set(), amount_col="y")
        self.assertEqual(len(clean), 1)
        self.assertEqual(info["excludedCount"], 0)

    def test_empty_frame(self):
        clean, info = dq.filter_excluded(pd.DataFrame({"sale_id": [], "y": []}), "sale_id", {"x"})
        self.assertEqual(info["excludedCount"], 0)


class LoadExcludedIdsTests(unittest.TestCase):
    def test_only_unreviewed_high_and_critical_are_requested_with_bound_params(self):
        captured = {}

        def fake_read(sql, params=None, expanding=()):
            captured.update(sql=sql, params=params, expanding=expanding)
            return pd.DataFrame({"sale_id": ["s1", "s2"]})

        ids = dq.load_excluded_sale_ids(read_sql_df=fake_read)
        self.assertEqual(ids, {"s1", "s2"})
        self.assertIn("is_reviewed = false", captured["sql"])
        self.assertIn("IN :severities", captured["sql"])
        self.assertEqual(captured["params"], {"severities": ["HIGH", "CRITICAL"]})
        self.assertEqual(captured["expanding"], ("severities",))

    def test_empty_result(self):
        self.assertEqual(dq.load_excluded_sale_ids(read_sql_df=lambda *a, **k: pd.DataFrame({"sale_id": []})), set())


class DescribeExclusionTests(unittest.TestCase):
    def test_empty_when_nothing_excluded(self):
        self.assertEqual(dq.describe_exclusion({"excludedCount": 0}), "")

    def test_singular_and_plural(self):
        self.assertIn("1 unusual sale was excluded", dq.describe_exclusion({"excludedCount": 1, "excludedAmount": 5.0}))
        self.assertIn("3 unusual sales were excluded", dq.describe_exclusion({"excludedCount": 3, "excludedAmount": 5.0}))


if __name__ == "__main__":
    unittest.main()
