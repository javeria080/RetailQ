"""Inventory prediction: consistent demand windows, stock status, atomic writes."""
import contextlib
import unittest
from unittest.mock import patch

import numpy as np
import pandas as pd

from app.ml import inventory_prediction as ip


def demand(product_id, entries):
    return pd.DataFrame({
        "product_id": [product_id] * len(entries),
        "ds": pd.to_datetime([d for d, _ in entries]),
        "units": [float(u) for _, u in entries],
    })


class StockStatusTests(unittest.TestCase):
    def test_single_definition_shared_with_dashboard_and_reports(self):
        self.assertEqual(ip.stock_status(0, 10), "OUT_OF_STOCK")
        self.assertEqual(ip.stock_status(-3, 10), "OUT_OF_STOCK")   # negatives are out of stock too
        self.assertEqual(ip.stock_status(10, 10), "LOW")
        self.assertEqual(ip.stock_status(1, 10), "LOW")
        self.assertEqual(ip.stock_status(11, 10), "OK")
        self.assertEqual(ip.stock_status(5, None), "OK")


class BuildProductSeriesTests(unittest.TestCase):
    END = pd.Timestamp("2026-10-10")
    START = pd.Timestamp("2026-04-01")

    def test_one_old_sale_is_not_inflated_into_a_daily_velocity(self):
        # 5 units sold ONCE, 10 days before the end of the data. The old logic averaged over a
        # 1-day series (5 units/day); now the window spans >= 28 days ending at the data end.
        df = demand("p", [("2026-09-30", 5)])
        series = ip.build_product_series(df, "p", self.START, self.END)
        self.assertGreaterEqual(len(series), ip.MIN_VELOCITY_WINDOW_DAYS)
        self.assertEqual(series.index.max(), self.END)
        self.assertAlmostEqual(series.mean(), 5 / len(series), places=6)
        self.assertLess(series.mean(), 0.2)

    def test_product_that_stopped_selling_decays_instead_of_keeping_old_velocity(self):
        df = demand("p", [("2026-06-01", 10), ("2026-06-02", 10)])
        series = ip.build_product_series(df, "p", self.START, self.END)
        self.assertEqual(series.index.max(), self.END)
        self.assertEqual(series.iloc[-30:].sum(), 0.0)

    def test_window_never_starts_before_the_lookback(self):
        df = demand("p", [("2026-01-05", 3)])
        series = ip.build_product_series(df, "p", self.START, self.END)
        self.assertEqual(series.index.min(), self.START)

    def test_unknown_product_yields_empty(self):
        self.assertEqual(len(ip.build_product_series(demand("p", [("2026-10-01", 1)]), "other", self.START, self.END)), 0)

    def test_other_products_do_not_leak_in(self):
        df = pd.concat([demand("p", [("2026-10-01", 1)]), demand("q", [("2026-10-02", 99)])])
        series = ip.build_product_series(df, "p", self.START, self.END)
        self.assertEqual(series.sum(), 1.0)


class ForecastUnitsTests(unittest.TestCase):
    def series(self, n, value=3.0):
        return pd.Series([value] * n, index=pd.date_range("2026-06-01", periods=n, freq="D"))

    def test_short_history_uses_the_mean(self):
        preds, method = ip.forecast_units(self.series(10, 2.0), 7)
        self.assertEqual(method, "mean")
        self.assertEqual(list(preds), [2.0] * 7)

    def test_medium_history_uses_the_weekday_baseline(self):
        preds, method = ip.forecast_units(self.series(40, 4.0), 7)
        self.assertEqual(method, "baseline")
        self.assertEqual(len(preds), 7)

    def test_long_history_without_xgboost_degrades_gracefully(self):
        with patch.object(ip.core, "xgb_forecast", side_effect=ImportError("no xgboost")):
            preds, method = ip.forecast_units(self.series(120, 4.0), 7)
        self.assertEqual(method, "baseline")
        self.assertEqual(len(preds), 7)

    def test_long_history_uses_ml_when_it_works(self):
        with patch.object(ip.core, "xgb_forecast", return_value=np.full(7, 9.0)):
            preds, method = ip.forecast_units(self.series(120, 4.0), 7)
        self.assertEqual(method, "xgboost")
        self.assertEqual(list(preds), [9.0] * 7)

    def test_an_absurd_day_is_capped_before_forecasting(self):
        s = self.series(40, 4.0) + np.random.default_rng(1).normal(0, 0.2, 40)
        s.iloc[20] = 100000.0
        preds, _ = ip.forecast_units(s, 7)
        self.assertLess(float(np.mean(preds)), 20.0)


class ConfidenceTests(unittest.TestCase):
    def test_ordering_ml_over_baseline_over_tiny_history(self):
        ml = ip.demand_confidence(120, 100, "xgboost")
        base = ip.demand_confidence(40, 30, "baseline")
        tiny = ip.demand_confidence(5, 2, "mean")
        self.assertGreater(ml, base)
        self.assertGreater(base, tiny)
        self.assertLessEqual(ml, 90.0)


class AtomicWriteTests(unittest.TestCase):
    def test_forecasts_and_alerts_are_replaced_on_the_same_connection(self):
        @contextlib.contextmanager
        def tx():
            yield "CONN"

        with patch.object(ip, "execute") as execute, patch.object(ip, "transaction", tx):
            ip._replace_inventory_outputs([{"id": "f"}], [{"id": "i", "_product_id": "p"}])

        statements = [c.args[0] for c in execute.call_args_list]
        self.assertEqual(len(statements), 4)
        self.assertTrue(statements[0].startswith("DELETE FROM forecasts"))
        self.assertTrue(statements[2].startswith("DELETE FROM business_insights"))
        self.assertEqual({c.kwargs["conn"] for c in execute.call_args_list}, {"CONN"})
        # the private _product_id helper key never reaches SQL
        self.assertNotIn("_product_id", execute.call_args_list[3].args[1][0])


class OverstockTests(unittest.TestCase):
    def test_flags_overstocked_product_exceeding_3x_reorder_and_4x_demand(self):
        flagged, info = ip.evaluate_overstock(current_qty=250, reorder_level=20, predicted_demand=30, mean_daily=2.0)
        self.assertTrue(flagged)
        self.assertGreater(info["excessUnits"], 0)
        self.assertEqual(info["daysCover"], 125.0)

    def test_flags_slow_moving_dead_stock(self):
        flagged, info = ip.evaluate_overstock(current_qty=60, reorder_level=10, predicted_demand=0, mean_daily=0.0)
        self.assertTrue(flagged)
        self.assertTrue(info["slowMoving"])

    def test_never_flags_low_or_healthy_stock(self):
        self.assertEqual(ip.evaluate_overstock(current_qty=10, reorder_level=10, predicted_demand=5, mean_daily=0.5)[0], False)
        self.assertEqual(ip.evaluate_overstock(current_qty=25, reorder_level=15, predicted_demand=20, mean_daily=1.5)[0], False)


if __name__ == "__main__":
    unittest.main()
