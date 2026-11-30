"""
Unit tests for app/ml/anomaly_detection.py - the pure scoring helpers and
the stale-flag clearing. No database or trained model is needed: the
module's `execute` / registry calls are patched.

Run (from ai-service/):  python -m unittest discover -s tests -t .
"""
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

from app.ml import anomaly_detection as ad


class BlendScoreTests(unittest.TestCase):
    def test_blends_model_and_rule_scores_with_the_documented_weights(self):
        reasons = [{"reason": "x", "weight": 20}, {"reason": "y", "weight": 10}]
        # model 50 * 0.6 + rules 30 * 0.7 = 30 + 21
        self.assertAlmostEqual(ad._blend_score(50.0, reasons), 51.0)

    def test_rule_contribution_is_capped(self):
        reasons = [{"reason": "x", "weight": 100}]
        # rules capped at 60 -> 60 * 0.7 = 42, model 0
        self.assertAlmostEqual(ad._blend_score(0.0, reasons), 42.0)

    def test_never_exceeds_100(self):
        reasons = [{"reason": "x", "weight": 100}]
        self.assertEqual(ad._blend_score(100.0, reasons), 100.0)

    def test_no_reasons_uses_only_the_model_score(self):
        self.assertAlmostEqual(ad._blend_score(80.0, []), 48.0)


class ModelScoreTests(unittest.TestCase):
    def test_scales_to_0_100(self):
        scores = ad._model_scores(np.array([-1.0, 0.0, 3.0]))
        self.assertAlmostEqual(float(scores.min()), 0.0, places=3)
        self.assertAlmostEqual(float(scores.max()), 100.0, places=3)

    def test_constant_input_does_not_divide_by_zero(self):
        scores = ad._model_scores(np.array([2.0, 2.0, 2.0]))
        self.assertTrue(np.all(np.isfinite(scores)))


class SeverityTests(unittest.TestCase):
    def test_thresholds(self):
        self.assertEqual(ad._severity(90), "CRITICAL")
        self.assertEqual(ad._severity(85), "CRITICAL")
        self.assertEqual(ad._severity(70), "HIGH")
        self.assertEqual(ad._severity(40), "MEDIUM")
        self.assertEqual(ad._severity(10), "LOW")


class RuleFlagTests(unittest.TestCase):
    @staticmethod
    def _row(**overrides):
        base = {"discount_ratio": 0.0, "grand_total": 100.0, "hour": 14, "status": "COMPLETED", "item_count": 2, "total_quantity": 3}
        base.update(overrides)
        return pd.Series(base)

    def test_ordinary_sale_has_no_flags(self):
        self.assertEqual(ad._rule_flags(self._row(), amount_p99=1000.0), [])

    def test_flags_heavy_discount_odd_hour_and_voided(self):
        flags = ad._rule_flags(self._row(discount_ratio=0.6, hour=3, status="VOIDED"), amount_p99=1000.0)
        reasons = " ".join(f["reason"] for f in flags)
        self.assertIn("Discount", reasons)
        self.assertIn("outside normal store hours", reasons)
        self.assertIn("voided", reasons)

    def test_flags_top_one_percent_amount(self):
        flags = ad._rule_flags(self._row(grand_total=5000.0), amount_p99=1000.0)
        self.assertTrue(any("top 1%" in f["reason"] for f in flags))


class StaleSaleIdTests(unittest.TestCase):
    def test_returns_evaluated_sales_that_were_not_flagged(self):
        self.assertEqual(ad._stale_sale_ids(["a", "b", "c", "d"], ["b", "d"]), ["a", "c"])

    def test_nothing_stale_when_everything_is_still_flagged(self):
        self.assertEqual(ad._stale_sale_ids(["a", "b"], ["a", "b"]), [])

    def test_everything_stale_when_nothing_is_flagged(self):
        self.assertEqual(ad._stale_sale_ids(["a", "b"], []), ["a", "b"])


class ClearStaleAnomaliesTests(unittest.TestCase):
    def test_deletes_only_unreviewed_rows_for_the_given_sales_using_bound_params(self):
        with patch.object(ad, "execute") as execute:
            ad._clear_stale_anomalies(["sale-1", "sale-2"])

        execute.assert_called_once()
        sql, params = execute.call_args.args
        self.assertIn("DELETE FROM sales_anomalies", sql)
        self.assertIn("is_reviewed = false", sql)  # reviewed rows (an analyst's decision) are kept
        self.assertIn("IN :sale_ids", sql)
        self.assertNotIn("sale-1", sql)  # ids are bound, never interpolated into the SQL
        self.assertEqual(params, {"sale_ids": ["sale-1", "sale-2"]})
        self.assertEqual(execute.call_args.kwargs["expanding"], ("sale_ids",))

    def test_does_nothing_for_an_empty_list(self):
        with patch.object(ad, "execute") as execute:
            self.assertEqual(ad._clear_stale_anomalies([]), 0)
        execute.assert_not_called()

    def test_chunks_large_lists(self):
        ids = [f"s{i}" for i in range(ad.STALE_DELETE_CHUNK * 2 + 5)]
        with patch.object(ad, "execute") as execute:
            ad._clear_stale_anomalies(ids)

        self.assertEqual(execute.call_count, 3)
        sent = [i for call in execute.call_args_list for i in call.args[1]["sale_ids"]]
        self.assertEqual(sent, ids)


class TrainAndPredictClearsStaleFlagsTests(unittest.TestCase):
    """End-to-end over the real IsolationForest with the DB layer patched."""

    @staticmethod
    def _sales(n=60):
        rng = np.random.default_rng(7)
        df = pd.DataFrame(
            {
                "sale_id": [f"sale-{i}" for i in range(n)],
                "status": ["COMPLETED"] * n,
                "subtotal": rng.uniform(80, 120, n),
                "discount": np.zeros(n),
                "grand_total": rng.uniform(80, 120, n),
                "sale_date": pd.to_datetime(["2026-09-01 14:00:00"] * n),
                "item_count": np.full(n, 2),
                "total_quantity": np.full(n, 3),
            }
        )
        df["discount_ratio"] = 0.0
        df["hour"] = 14
        df["dow"] = 1
        # One clearly abnormal sale: huge amount, near-total discount, 3am, voided.
        df.loc[0, ["subtotal", "grand_total"]] = [50000.0, 50000.0]
        df.loc[0, "discount_ratio"] = 0.9
        df.loc[0, "hour"] = 3
        df.loc[0, "status"] = "VOIDED"
        return df

    def test_flags_the_outlier_and_clears_flags_for_every_other_evaluated_sale(self):
        df = self._sales()
        upserted, cleared = [], []

        with patch.object(ad, "_load_sale_features", return_value=df), \
             patch.object(ad.registry, "start_run", return_value={"id": "run-1", "version": "v1"}), \
             patch.object(ad.registry, "complete_run"), \
             patch.object(ad.registry, "fail_run"), \
             patch.object(ad, "_upsert_anomalies", side_effect=lambda rows: upserted.extend(rows)), \
             patch.object(ad, "_clear_stale_anomalies", side_effect=lambda ids: cleared.extend(ids) or len(ids)):
            metrics = ad.train_and_predict()

        flagged = {r["sale_id"] for r in upserted}
        self.assertIn("sale-0", flagged)
        # every evaluated sale is either (re)flagged or cleared - none is left stale
        self.assertEqual(flagged | set(cleared), set(df["sale_id"]))
        self.assertEqual(flagged & set(cleared), set())
        self.assertEqual(metrics["staleFlagsCleared"], len(cleared))
        self.assertEqual(metrics["salesEvaluated"], len(df))

    def test_clearing_happens_after_the_upsert(self):
        order = []
        with patch.object(ad, "_load_sale_features", return_value=self._sales()), \
             patch.object(ad.registry, "start_run", return_value={"id": "r", "version": "v"}), \
             patch.object(ad.registry, "complete_run"), \
             patch.object(ad, "_upsert_anomalies", side_effect=lambda rows: order.append("upsert")), \
             patch.object(ad, "_clear_stale_anomalies", side_effect=lambda ids: order.append("clear") or 0):
            ad.train_and_predict()

        self.assertEqual(order, ["upsert", "clear"])


if __name__ == "__main__":
    unittest.main()
