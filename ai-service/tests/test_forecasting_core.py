"""
Forecasting core: fallback chain (Prophet -> XGBoost -> historical baseline),
accuracy metrics, rolling-origin backtest and model selection.

No DB, Prophet or XGBoost is required: model functions are injected, and the
"both models unavailable" case is exercised for real (the lazy imports raise
ImportError when the packages are absent, and a failing fake covers machines
where they ARE installed).

Run (from ai-service/):  python -m unittest discover -s tests -t .
"""
import unittest
from datetime import date

import numpy as np
import pandas as pd

from app.ml import forecasting_core as fc


def weekly_series(days=120, base=1000.0, weekend_boost=400.0, noise=0.0, seed=1, start="2026-03-01"):
    rng = np.random.default_rng(seed)
    idx = pd.date_range(start, periods=days, freq="D")
    y = np.array([base + (weekend_boost if d.dayofweek >= 5 else 0.0) for d in idx], dtype=float)
    if noise:
        y = y + rng.normal(0, noise, len(y))
    return pd.Series(np.maximum(y, 0), index=idx, name="y").rename_axis("ds")


def failing_model(series, steps):
    raise RuntimeError("CmdStan installation not found")


def perfect_weekly_model(series, steps):
    """Stands in for a good ML model: repeats the last observed week."""
    last_week = series.iloc[-7:].values
    return np.array([last_week[i % 7] for i in range(steps)], dtype=float)


def terrible_model(series, steps):
    return np.full(steps, 99999.0)


class MetricsTests(unittest.TestCase):
    def test_known_values(self):
        m = fc.accuracy_metrics([100, 200, 300], [110, 190, 330])
        self.assertAlmostEqual(m["mae"], (10 + 10 + 30) / 3, places=3)
        self.assertAlmostEqual(m["rmse"], np.sqrt((100 + 100 + 900) / 3), places=3)
        self.assertAlmostEqual(m["wape"], 50 / 600, places=3)
        self.assertAlmostEqual(m["bias"], (10 - 10 + 30) / 3, places=3)
        self.assertIsNotNone(m["mape"])

    def test_mape_is_undefined_when_actuals_contain_zero(self):
        m = fc.accuracy_metrics([0, 100], [10, 90])
        self.assertIsNone(m["mape"])
        self.assertIsNotNone(m["smape"])

    def test_wape_none_when_all_actuals_zero(self):
        self.assertIsNone(fc.accuracy_metrics([0, 0], [1, 1])["wape"])

    def test_empty_input(self):
        self.assertEqual(fc.accuracy_metrics([], [])["n"], 0)


class PrepareSeriesTests(unittest.TestCase):
    def test_fills_missing_days_with_zero_and_sums_duplicates(self):
        df = pd.DataFrame({"ds": ["2026-01-01", "2026-01-01", "2026-01-04"], "y": [10, 5, 7]})
        s = fc.prepare_daily_series(df)
        self.assertEqual(list(s.values), [15.0, 0.0, 0.0, 7.0])
        self.assertEqual(s.index.freqstr, "D")

    def test_empty(self):
        self.assertEqual(len(fc.prepare_daily_series(pd.DataFrame({"ds": [], "y": []}))), 0)


class WinsorizeTests(unittest.TestCase):
    def test_caps_an_absurd_day_without_touching_normal_days(self):
        s = weekly_series(60, noise=30)
        s.iloc[30] = 5_000_000.0
        clipped, n = fc.winsorize_series(s)
        self.assertEqual(n, 1)
        self.assertLess(clipped.iloc[30], 10_000)
        pd.testing.assert_series_equal(clipped.drop(clipped.index[30]), s.drop(s.index[30]))

    def test_clean_series_is_unchanged(self):
        s = weekly_series(60, noise=20)
        _, n = fc.winsorize_series(s)
        self.assertEqual(n, 0)

    def test_weekend_peaks_are_not_mistaken_for_outliers(self):
        # Regression: a global median/MAD treated every weekend (1400 vs 1000) as an outlier.
        s = weekly_series(120, noise=10)
        _, n = fc.winsorize_series(s)
        self.assertEqual(n, 0)

    def test_too_few_open_days_is_a_noop(self):
        s = pd.Series([0.0] * 20 + [100.0] * 5, index=pd.date_range("2026-01-01", periods=25))
        self.assertEqual(fc.winsorize_series(s)[1], 0)


class BaselineTests(unittest.TestCase):
    def test_uses_same_weekday_average(self):
        s = weekly_series(70)
        pred = fc.baseline_forecast(s, 7)
        for i, ds in enumerate(pd.date_range(s.index.max() + pd.Timedelta(days=1), periods=7)):
            expected = 1400.0 if ds.dayofweek >= 5 else 1000.0
            self.assertAlmostEqual(pred[i], expected, places=3)

    def test_single_observation(self):
        s = pd.Series([50.0], index=pd.date_range("2026-01-01", periods=1))
        self.assertEqual(list(fc.baseline_forecast(s, 3)), [50.0, 50.0, 50.0])

    def test_empty_raises(self):
        with self.assertRaises(fc.ForecastError):
            fc.baseline_forecast(pd.Series(dtype=float), 3)


class FallbackChainTests(unittest.TestCase):
    TODAY = date(2026, 7, 1)

    def run_fc(self, series, model_fns, horizon=14):
        return fc.run_forecast(series, horizon, today=self.TODAY, model_fns=model_fns)

    def test_both_models_failing_falls_back_to_baseline_with_reasons(self):
        s = weekly_series(120, noise=40)
        result = self.run_fc(s, {"prophet": failing_model, "xgboost": failing_model})
        self.assertEqual(result["method"], "baseline")
        self.assertTrue(result["usedFallback"])
        self.assertEqual(len(result["values"]), 14)
        self.assertIn("prophet", result["modelErrors"])
        self.assertIn("xgboost", result["modelErrors"])
        self.assertTrue(any("CmdStan" in w for w in result["warnings"]))
        self.assertIsNotNone(result["selectedMetrics"].get("wape"))

    def test_real_default_models_unavailable_here_still_forecasts(self):
        # In a minimal environment neither prophet nor xgboost is installed; on a full install they
        # may be. Either way a forecast MUST be produced, never an exception.
        result = fc.run_forecast(weekly_series(120, noise=40), 14, today=self.TODAY)
        self.assertEqual(len(result["dates"]), 14)
        self.assertIn(result["method"], {"baseline", "prophet", "xgboost", "prophet+xgboost"})

    def test_one_model_failing_uses_the_other(self):
        s = weekly_series(120, noise=25)
        result = self.run_fc(s, {"prophet": failing_model, "xgboost": perfect_weekly_model})
        self.assertIn(result["method"], {"xgboost", "baseline"})
        self.assertIn("prophet", result["modelErrors"])

    def test_good_models_are_blended_and_beat_baseline_on_trending_data(self):
        idx = pd.date_range("2026-02-01", periods=150, freq="D")
        trend = np.arange(150) * 20.0
        s = pd.Series(1000 + trend + np.array([300 if d.dayofweek >= 5 else 0 for d in idx]), index=idx).rename_axis("ds")

        def trend_model(series, steps):
            x = np.arange(len(series))
            slope, intercept = np.polyfit(x, series.values, 1)
            out = []
            for i in range(1, steps + 1):
                ds = series.index.max() + pd.Timedelta(days=i)
                out.append(intercept + slope * (len(series) - 1 + i) + (300 if ds.dayofweek >= 5 else 0))
            return np.array(out)

        result = self.run_fc(s, {"prophet": trend_model, "xgboost": trend_model})
        self.assertEqual(result["method"], "prophet+xgboost")
        self.assertLess(result["metrics"]["prophet+xgboost"]["wape"], result["metrics"]["baseline"]["wape"])
        self.assertFalse(result["usedFallback"])

    def test_bad_model_is_rejected_in_favour_of_baseline(self):
        result = self.run_fc(weekly_series(120, noise=20), {"prophet": terrible_model, "xgboost": terrible_model})
        self.assertEqual(result["method"], "baseline")

    def test_short_history_still_forecasts_via_baseline(self):
        s = weekly_series(10)
        result = self.run_fc(s, {"prophet": failing_model, "xgboost": failing_model}, horizon=7)
        self.assertEqual(result["method"], "baseline")
        self.assertEqual(len(result["values"]), 7)
        self.assertLessEqual(result["confidence"], 50.0)

    def test_empty_history_raises_forecast_error(self):
        with self.assertRaises(fc.ForecastError):
            fc.run_forecast(pd.Series(dtype=float), 7, today=self.TODAY)

    def test_stale_data_bridges_the_gap_and_only_returns_future_days(self):
        s = weekly_series(100, start="2026-03-01")  # ends 2026-06-08, "today" is 07-01 -> 23 days stale
        result = self.run_fc(s, {"prophet": failing_model, "xgboost": failing_model}, horizon=10)
        self.assertEqual(result["dates"][0], self.TODAY)
        self.assertEqual(len(result["dates"]), 10)
        self.assertGreater(result["staleDays"], 7)
        self.assertTrue(any("ends" in w for w in result["warnings"]))
        self.assertLess(result["confidence"], 75.0)

    def test_forecast_values_are_non_negative_and_bands_ordered(self):
        result = self.run_fc(weekly_series(120, noise=300), {"prophet": failing_model, "xgboost": failing_model})
        for lo, v, hi in zip(result["lower"], result["values"], result["upper"]):
            self.assertGreaterEqual(lo, 0)
            self.assertLessEqual(lo, v)
            self.assertLessEqual(v, hi)

    def test_anomalous_day_does_not_inflate_the_forecast(self):
        clean = weekly_series(120, noise=20)
        dirty = clean.copy()
        dirty.iloc[-3] = 9_000_000.0  # a typo'd sale
        fns = {"prophet": failing_model, "xgboost": failing_model}
        a = self.run_fc(clean, fns)
        b = self.run_fc(dirty, fns)
        self.assertEqual(b["clippedDays"], 1)
        self.assertLess(abs(sum(b["values"]) - sum(a["values"])) / sum(a["values"]), 0.15)


class SelectionTests(unittest.TestCase):
    def test_baseline_kept_when_model_is_not_clearly_better(self):
        metrics = {"baseline": {"wape": 0.20}, "xgboost": {"wape": 0.199}}
        self.assertEqual(fc.select_method(metrics), "baseline")

    def test_model_selected_when_clearly_better(self):
        metrics = {"baseline": {"wape": 0.30}, "xgboost": {"wape": 0.15}, "prophet": {"wape": 0.18}}
        self.assertEqual(fc.select_method(metrics), "xgboost")

    def test_ties_prefer_the_blend(self):
        metrics = {"baseline": {"wape": 0.30}, "prophet": {"wape": 0.10}, "prophet+xgboost": {"wape": 0.10}}
        self.assertEqual(fc.select_method(metrics), "prophet+xgboost")

    def test_falls_back_to_rmse_when_wape_undefined(self):
        metrics = {"baseline": {"wape": None, "rmse": 10.0}, "prophet": {"wape": None, "rmse": 4.0}}
        self.assertEqual(fc.select_method(metrics), "prophet")


class ConfidenceTests(unittest.TestCase):
    def test_derived_from_wape_and_clamped(self):
        self.assertEqual(fc.confidence_from_metrics({"wape": 0.10}, "xgboost", 0, 200), 90.0)
        self.assertEqual(fc.confidence_from_metrics({"wape": 0.0}, "xgboost", 0, 200), 95.0)
        self.assertEqual(fc.confidence_from_metrics({"wape": 5.0}, "xgboost", 0, 200), 20.0)

    def test_baseline_is_capped(self):
        self.assertLessEqual(fc.confidence_from_metrics({"wape": 0.01}, "baseline", 0, 200), 75.0)

    def test_stale_data_is_penalised(self):
        fresh = fc.confidence_from_metrics({"wape": 0.1}, "xgboost", 0, 200)
        stale = fc.confidence_from_metrics({"wape": 0.1}, "xgboost", 40, 200)
        self.assertLess(stale, fresh)


class BacktestPlanTests(unittest.TestCase):
    def test_long_history_uses_multiple_folds(self):
        holdout, folds = fc.choose_backtest_plan(400, 30)
        self.assertEqual(folds, 3)
        self.assertLessEqual(holdout, 28)

    def test_short_history_single_fold(self):
        self.assertEqual(fc.choose_backtest_plan(30, 14)[1], 1)


if __name__ == "__main__":
    unittest.main()
