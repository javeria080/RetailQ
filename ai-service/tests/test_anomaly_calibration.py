"""Anomaly detection fixes: inliers score 0, date-only imports don't trip the
'odd hour' rule, hours are judged in store-local time."""
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

from app.ml import anomaly_detection as ad


class ModelScoreCalibrationTests(unittest.TestCase):
    def test_inliers_score_zero_even_when_they_are_the_most_unusual_of_a_clean_set(self):
        # All decision values > 0 (flipped: negative) => the model sees NO outliers.
        scores = ad._model_scores(np.array([-0.30, -0.25, -0.10, -0.05]))
        self.assertTrue(np.all(scores == 0))

    def test_only_outliers_are_scaled_relative_to_the_worst(self):
        scores = ad._model_scores(np.array([-0.2, 0.1, 0.2]))
        self.assertEqual(scores[0], 0.0)
        self.assertAlmostEqual(float(scores[2]), 100.0, places=3)
        self.assertAlmostEqual(float(scores[1]), 50.0, places=3)


class OddHourRuleTests(unittest.TestCase):
    @staticmethod
    def row(**o):
        base = {"discount_ratio": 0.0, "grand_total": 100.0, "hour": 0, "status": "COMPLETED", "item_count": 2, "total_quantity": 3}
        base.update(o)
        return pd.Series(base)

    def test_midnight_from_a_date_only_import_is_not_flagged(self):
        flags = ad._rule_flags(self.row(hour=0, has_time=False), amount_p99=1000.0)
        self.assertEqual(flags, [])

    def test_a_real_3am_timestamp_is_still_flagged(self):
        flags = ad._rule_flags(self.row(hour=3, has_time=True), amount_p99=1000.0)
        self.assertTrue(any("outside normal store hours" in f["reason"] for f in flags))

    def test_rows_without_the_column_keep_the_old_behaviour(self):
        flags = ad._rule_flags(self.row(hour=3), amount_p99=1000.0)
        self.assertTrue(any("outside normal store hours" in f["reason"] for f in flags))


class LoadFeaturesTests(unittest.TestCase):
    def test_hour_is_store_local_and_date_only_rows_have_no_time(self):
        raw = pd.DataFrame({
            "sale_id": ["a", "b"],
            "status": ["COMPLETED", "COMPLETED"],
            "subtotal": [100.0, 100.0], "discount": [0.0, 0.0], "grand_total": [100.0, 100.0],
            # a: 22:30 UTC = 03:30 next day in Karachi (a real timestamp).
            # b: what the importer stores for a date-only value - noon STORE-LOCAL = 07:00 UTC in Karachi.
            "sale_date": pd.to_datetime(["2026-09-01 22:30:00", "2026-09-01 07:00:00"]),
            "item_count": [1, 1], "total_quantity": [1, 1],
        })
        with patch.object(ad, "read_sql_df", return_value=raw), \
             patch.object(ad.settings, "STORE_TIMEZONE", "Asia/Karachi", create=True):
            df = ad._load_sale_features()
        self.assertEqual(df.loc[0, "hour"], 3)
        self.assertTrue(bool(df.loc[0, "has_time"]))
        self.assertFalse(bool(df.loc[1, "has_time"]))


if __name__ == "__main__":
    unittest.main()
