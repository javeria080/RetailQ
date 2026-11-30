"""Business-insights SQL safety (bound parameters, atomic replace) and the
trustworthiness rules of build_insights()."""
import contextlib
import unittest
from unittest.mock import patch

import pandas as pd

from app.ml import business_insights as bi


@contextlib.contextmanager
def fake_transaction():
    yield "CONN"


class ReplaceInsightsTests(unittest.TestCase):
    def test_delete_uses_an_expanding_bound_parameter_not_string_interpolation(self):
        with patch.object(bi, "execute") as execute, patch.object(bi, "transaction", fake_transaction):
            bi._replace_insights([])

        execute.assert_called_once()
        sql, params = execute.call_args.args
        self.assertEqual(sql, "DELETE FROM business_insights WHERE type IN :types")
        self.assertEqual(params, {"types": list(bi.MANAGED_TYPES)})
        self.assertEqual(execute.call_args.kwargs["expanding"], ("types",))
        for managed_type in bi.MANAGED_TYPES:
            self.assertNotIn(managed_type, sql)  # nothing is spliced into the SQL text

    def test_inserts_new_rows_after_deleting_inside_ONE_transaction(self):
        rows = [{"id": "1", "title": "t", "type": "SALES_TREND", "description": "d", "metric_value": 1.0,
                 "period_start": None, "period_end": None, "generated_at": None, "created_at": None, "updated_at": None}]
        with patch.object(bi, "execute") as execute, patch.object(bi, "transaction", fake_transaction):
            bi._replace_insights(rows)

        self.assertEqual(execute.call_count, 2)
        self.assertIn("DELETE", execute.call_args_list[0].args[0])
        self.assertIn("INSERT INTO business_insights", execute.call_args_list[1].args[0])
        self.assertEqual(execute.call_args_list[1].args[1], rows)
        # Atomicity: both statements ran on the SAME connection from transaction().
        self.assertEqual([c.kwargs["conn"] for c in execute.call_args_list], ["CONN", "CONN"])

    def test_a_failed_insert_propagates_so_the_transaction_rolls_back(self):
        rolled_back = []

        @contextlib.contextmanager
        def tx():
            try:
                yield "CONN"
            except Exception:
                rolled_back.append(True)
                raise

        def boom(sql, *a, **k):
            if "INSERT" in sql:
                raise RuntimeError("insert failed")

        with patch.object(bi, "execute", side_effect=boom), patch.object(bi, "transaction", tx):
            with self.assertRaises(RuntimeError):
                bi._replace_insights([{"id": "1"}])
        self.assertEqual(rolled_back, [True])


def _sales(days, per_day=1000.0, start="2026-08-01", customer=lambda i: None):
    idx = pd.date_range(start, periods=days, freq="D")
    return pd.DataFrame({
        "sale_id": [f"s{i}" for i in range(days)],
        "customer_id": [customer(i) for i in range(days)],
        "day": idx,
        "grand_total": [per_day] * days,
    })


def _items(days, start="2026-08-01", name="Cola", amount=500.0):
    idx = pd.date_range(start, periods=days, freq="D")
    return pd.DataFrame({"product_id": ["p1"] * days, "name": [name] * days, "day": idx, "subtotal": [amount] * days})


class BuildInsightsTests(unittest.TestCase):
    def types(self, rows):
        return {r["type"] for r in rows}

    def test_anchor_never_includes_todays_partial_day(self):
        today = pd.Timestamp("2026-10-18")
        self.assertEqual(bi.anchor_end_day(pd.Timestamp("2026-10-18"), today), pd.Timestamp("2026-10-17"))
        self.assertEqual(bi.anchor_end_day(pd.Timestamp("2026-10-10"), today), pd.Timestamp("2026-10-10"))

    def test_stale_historical_data_still_produces_insights_and_says_how_old_it_is(self):
        sales = _sales(70, start="2026-01-01")  # ends 2026-03-11; "today" is October
        rows = bi.build_insights(sales, _items(70, start="2026-01-01"), pd.Timestamp("2026-03-11"), pd.Timestamp("2026-10-18"))
        self.assertTrue({"SALES_TREND", "REVENUE_ANALYSIS", "PRODUCT_PERFORMANCE"} <= self.types(rows))
        self.assertTrue(all("days ago" in r["description"] for r in rows if r["type"] in ("SALES_TREND", "REVENUE_ANALYSIS")))

    def test_no_prior_period_is_reported_honestly_not_as_up_0_percent(self):
        sales = _sales(20, start="2026-09-20")  # only ~20 days of history: no prior 30-day window
        rows = bi.build_insights(sales, _items(20, start="2026-09-20"), pd.Timestamp("2026-10-09"), pd.Timestamp("2026-10-10"))
        rev = next(r for r in rows if r["type"] == "REVENUE_ANALYSIS")
        self.assertIn("no comparison is available", rev["description"])
        self.assertNotIn("up 0.0%", rev["description"])
        self.assertIsNone(rev["metric_value"])

    def test_revenue_change_is_computed_when_a_prior_period_exists(self):
        prev = _sales(30, per_day=1000.0, start="2026-08-01")
        cur = _sales(30, per_day=1500.0, start="2026-08-31")
        cur["sale_id"] = [f"c{i}" for i in range(30)]
        sales = pd.concat([prev, cur], ignore_index=True)
        rows = bi.build_insights(sales, _items(0), pd.Timestamp("2026-09-29"), pd.Timestamp("2026-09-30"))
        rev = next(r for r in rows if r["type"] == "REVENUE_ANALYSIS")
        self.assertAlmostEqual(rev["metric_value"], 50.0, places=1)
        self.assertIn("up 50.0%", rev["description"])

    def test_exclusion_note_is_mentioned(self):
        rows = bi.build_insights(_sales(40), _items(40), pd.Timestamp("2026-09-09"), pd.Timestamp("2026-09-10"),
                                 {"excludedCount": 2, "excludedAmount": 9000000.0})
        rev = next(r for r in rows if r["type"] == "REVENUE_ANALYSIS")
        self.assertIn("2 unusual sales were excluded", rev["description"])
        self.assertIn("9,000,000.00", rev["description"])

    def test_a_single_extreme_day_does_not_swing_the_trend(self):
        sales = _sales(40, per_day=1000.0)
        sales.loc[20, "grand_total"] = 50_000_000.0  # would dominate an uncapped regression
        sales["grand_total"] = sales["grand_total"] + pd.Series(range(40)) * 0.5  # tiny natural variation
        rows = bi.build_insights(sales, _items(40), pd.Timestamp("2026-09-09"), pd.Timestamp("2026-09-10"))
        trend = next(r for r in rows if r["type"] == "SALES_TREND")
        self.assertLess(abs(trend["metric_value"]), 5.0)

    def test_too_few_days_gives_no_trend(self):
        rows = bi.build_insights(_sales(4), _items(4), pd.Timestamp("2026-08-04"), pd.Timestamp("2026-08-05"))
        self.assertNotIn("SALES_TREND", self.types(rows))

    def test_empty_data_gives_no_rows(self):
        empty = pd.DataFrame({"sale_id": [], "customer_id": [], "day": pd.to_datetime([]), "grand_total": []})
        self.assertEqual(bi.build_insights(empty, _items(0), pd.Timestamp("2026-09-09"), pd.Timestamp("2026-09-10")), [])

    def test_customer_behaviour_needs_identified_customers(self):
        rows = bi.build_insights(_sales(40), _items(40), pd.Timestamp("2026-09-09"), pd.Timestamp("2026-09-10"))
        self.assertNotIn("CUSTOMER_BEHAVIOR", self.types(rows))
        rows = bi.build_insights(_sales(40, customer=lambda i: f"c{i % 5}"), _items(40), pd.Timestamp("2026-09-09"), pd.Timestamp("2026-09-10"))
        self.assertIn("CUSTOMER_BEHAVIOR", self.types(rows))

    def test_peak_hours_staffing_insight_generated_when_local_hour_present(self):
        sales = _sales(10, per_day=500.0)
        sales["local_hour"] = [17, 17, 17, 18, 18, 10, 11, 17, 18, 12]
        rows = bi.build_insights(sales, _items(10), pd.Timestamp("2026-08-10"), pd.Timestamp("2026-08-11"))
        peak = next((r for r in rows if "Peak hours" in r["title"]), None)
        self.assertIsNotNone(peak)
        self.assertIn("17:00", peak["description"])
        self.assertEqual(peak["metric_value"], 70.0)


if __name__ == "__main__":
    unittest.main()
