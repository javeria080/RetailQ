"""sales_forecasting I/O wrapper: store-local days, anomaly exclusion, registry
metrics, caching between train() and predict(), and atomic replacement."""
import contextlib
import unittest
from unittest.mock import MagicMock, patch

import pandas as pd

from app.ml import sales_forecasting as sf


def raw_sales(n_days=60, per_day=1000.0, start="2026-08-01 08:00:00", bad_on=None):
    idx = pd.date_range(start, periods=n_days, freq="D")
    y = [per_day + (300 if d.dayofweek >= 5 else 0) for d in idx]
    df = pd.DataFrame({"sale_id": [f"s{i}" for i in range(n_days)], "sale_date": idx, "y": y})
    if bad_on is not None:
        df.loc[bad_on, "y"] = 9_000_000.0
    return df


FAKE_TODAY = pd.Timestamp("2026-10-20 10:00:00")


class LoadDailySalesTests(unittest.TestCase):
    def load(self, df, excluded=(), tz="UTC"):
        with patch.object(sf, "_load_sales_rows", return_value=df.copy()), \
             patch.object(sf.data_quality, "load_excluded_sale_ids", return_value=set(excluded)), \
             patch.object(sf.settings, "STORE_TIMEZONE", tz, create=True):
            return sf._load_daily_sales(None)

    def test_excludes_unreviewed_anomalous_sales_and_reports_them(self):
        df = raw_sales(40, bad_on=10)
        daily, info = self.load(df, excluded={"s10"})
        self.assertEqual(info["excludedCount"], 1)
        self.assertEqual(info["excludedAmount"], 9_000_000.0)
        self.assertLess(daily["y"].max(), 5000)
        self.assertEqual(len(daily), 39)

    def test_days_are_bucketed_in_store_local_time(self):
        # 22:00 UTC on 2026-08-01 is 03:00 on 2026-08-02 in Karachi.
        df = pd.DataFrame({"sale_id": ["a"], "sale_date": pd.to_datetime(["2026-08-01 22:00:00"]), "y": [10.0]})
        daily, _ = self.load(df, tz="Asia/Karachi")
        self.assertEqual(pd.Timestamp(daily["ds"].iloc[0]), pd.Timestamp("2026-08-02"))
        daily_utc, _ = self.load(df, tz="UTC")
        self.assertEqual(pd.Timestamp(daily_utc["ds"].iloc[0]), pd.Timestamp("2026-08-01"))

    def test_empty(self):
        daily, info = self.load(pd.DataFrame({"sale_id": [], "sale_date": pd.to_datetime([]), "y": []}))
        self.assertEqual(len(daily), 0)
        self.assertEqual(info["excludedCount"], 0)


class PipelineWiringTests(unittest.TestCase):
    def setUp(self):
        sf._cache.clear()
        self.patches = [
            patch.object(sf, "now_utc", return_value=FAKE_TODAY.to_pydatetime()),
            patch.object(sf, "_load_sales_rows", side_effect=lambda pid: raw_sales(60)),
            patch.object(sf.data_quality, "load_excluded_sale_ids", return_value=set()),
            patch.object(sf.settings, "STORE_TIMEZONE", "UTC", create=True),
            patch.object(sf.settings, "MIN_TRAINING_ROWS", 20, create=True),
            patch.object(sf.settings, "SALES_FORECAST_HORIZON_DAYS", 14, create=True),
            patch.object(sf.settings, "FORECAST_LOOKBACK_DAYS", 730, create=True),
            # Make the "no Prophet / no XGBoost installed" situation explicit & deterministic.
            patch.object(sf.core, "default_model_fns", return_value={
                "prophet": MagicMock(side_effect=RuntimeError("CmdStan installation not found")),
                "xgboost": MagicMock(side_effect=ImportError("No module named xgboost")),
            }),
            patch.object(sf.registry, "start_run", return_value={"id": "run-1", "version": "v1"}),
            patch.object(sf.registry, "complete_run"),
            patch.object(sf.registry, "fail_run"),
            patch.object(sf.registry, "latest_ready", return_value=None),
        ]
        for p in self.patches:
            p.start()
        self.addCleanup(lambda: [p.stop() for p in reversed(self.patches)])

    def test_train_records_real_metrics_and_the_fallback_reason(self):
        summary = sf.train()
        self.assertEqual(summary["metrics"]["method"], "baseline")
        self.assertTrue(summary["metrics"]["usedFallback"])
        self.assertIn("prophet", summary["metrics"]["modelErrors"])
        self.assertIsNotNone(summary["metrics"]["wape"])
        self.assertIn("baseline", summary["metrics"]["models"])
        complete_kwargs = sf.registry.complete_run.call_args.kwargs
        self.assertEqual(complete_kwargs["training_rows"], 60)
        self.assertEqual(complete_kwargs["metrics"]["trainingDays"], 60)

    def test_not_enough_history_is_a_clear_error(self):
        with patch.object(sf, "_load_sales_rows", return_value=raw_sales(5)):
            with self.assertRaisesRegex(ValueError, "Not enough daily sales history"):
                sf.train()

    def test_train_then_predict_reuses_the_result_and_registers_once(self):
        sf.train()
        with patch.object(sf, "_replace_forecasts") as replace:
            rows = sf.generate_forecast()
        self.assertEqual(sf.registry.start_run.call_count, 1)  # predict did not re-run the pipeline
        self.assertEqual(len(rows), 14)
        replace.assert_called_once()

    def test_predict_alone_registers_its_own_run(self):
        with patch.object(sf, "_replace_forecasts"):
            sf.generate_forecast()
        self.assertEqual(sf.registry.start_run.call_count, 1)

    def test_forecast_rows_are_future_dated_typed_and_non_negative(self):
        with patch.object(sf, "_replace_forecasts") as replace:
            rows = sf.generate_forecast()
        self.assertEqual(rows[0]["type"], "SALES_FORECAST")
        self.assertIsNone(rows[0]["product_id"])
        self.assertGreaterEqual(rows[0]["period_start"], FAKE_TODAY.normalize().to_pydatetime())
        self.assertTrue(all(r["predicted_value"] >= 0 for r in rows))
        self.assertTrue(all(0 <= r["lower_bound"] <= r["predicted_value"] <= r["upper_bound"] for r in rows))
        self.assertTrue(all(20 <= r["confidence_score"] <= 95 for r in rows))
        self.assertGreaterEqual(rows[0]["confidence_score"], rows[-1]["confidence_score"])
        replace.assert_called_once_with("SALES_FORECAST", None, rows)

    def test_product_forecast_is_a_demand_forecast(self):
        with patch.object(sf, "_replace_forecasts"):
            rows = sf.generate_forecast(product_id="prod-1", horizon_days=7)
        self.assertEqual({r["type"] for r in rows}, {"DEMAND_FORECAST"})
        self.assertEqual({r["product_id"] for r in rows}, {"prod-1"})
        self.assertEqual(len(rows), 7)


class AtomicReplaceTests(unittest.TestCase):
    def test_delete_and_insert_share_one_transaction(self):
        @contextlib.contextmanager
        def tx():
            yield "CONN"

        with patch.object(sf, "execute") as execute, patch.object(sf, "transaction", tx):
            sf._replace_forecasts("SALES_FORECAST", None, [{"id": "1"}])
        self.assertEqual(execute.call_count, 2)
        self.assertTrue(execute.call_args_list[0].args[0].strip().startswith("DELETE FROM forecasts"))
        self.assertEqual({c.kwargs["conn"] for c in execute.call_args_list}, {"CONN"})

    def test_failed_insert_rolls_back_the_delete(self):
        state = {"committed": False, "rolled_back": False}

        @contextlib.contextmanager
        def tx():
            try:
                yield "CONN"
                state["committed"] = True
            except Exception:
                state["rolled_back"] = True
                raise

        def fake_execute(sql, params=None, expanding=(), conn=None):
            if sql.strip().startswith("INSERT"):
                raise RuntimeError("db down")

        with patch.object(sf, "execute", side_effect=fake_execute), patch.object(sf, "transaction", tx):
            with self.assertRaises(RuntimeError):
                sf._replace_forecasts("SALES_FORECAST", None, [{"id": "1"}])
        self.assertTrue(state["rolled_back"])
        self.assertFalse(state["committed"])


if __name__ == "__main__":
    unittest.main()
