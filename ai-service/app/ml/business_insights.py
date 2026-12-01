"""
RETAILQ AI Service - Business Insights
Statistical (pandas/numpy) analysis over recent sales, producing plain-English
insight rows for the dashboard: revenue trend direction & strength, period-over-
period revenue comparison, top product, and customer behaviour signals.
Writes into the EXISTING `business_insights` table for every type EXCEPT
INVENTORY_ALERT, which `inventory_prediction.py` owns.

Why insights are now trustworthy (each point is unit-tested):

  * Windows are anchored to the LATEST DATA, not to "now". With historical or
    stale imports the old code produced no insight (or "up 0.0%"); now it
    analyses the last complete 30 days of the data and says how old they are.
  * Only COMPLETE days are analysed - today's partial day no longer drags the
    trend line down.
  * Days are STORE-LOCAL days, not UTC days.
  * Unreviewed HIGH/CRITICAL anomalous sales are excluded and the text says how
    many (and how much revenue) - one mistyped sale can't headline an insight.
  * The trend slope uses a winsorised daily series and needs >= 7 days.
  * With no prior period the text says there is nothing to compare, instead of
    reporting a fake "0.0%".
"""
from __future__ import annotations

from datetime import timedelta

import numpy as np
import pandas as pd

from app.config import settings
from app.db import execute, new_id, now_utc, read_sql_df, transaction
from app.logger import logger
from app.ml import data_quality, forecasting_core as core, registry

MODEL_NAME = "business_insights"
WINDOW_DAYS = 30
MIN_TREND_DAYS = 7
STALE_NOTE_AFTER_DAYS = 7
MANAGED_TYPES = ("SALES_TREND", "REVENUE_ANALYSIS", "PRODUCT_PERFORMANCE", "CUSTOMER_BEHAVIOR")


def _period_bounds(now: pd.Timestamp) -> tuple:
    """Kept for backwards compatibility: (previous_start, current_start, now)."""
    current_start = now - timedelta(days=WINDOW_DAYS)
    previous_start = now - timedelta(days=WINDOW_DAYS * 2)
    return previous_start, current_start, now


def anchor_end_day(last_data_day: pd.Timestamp, today_local: pd.Timestamp) -> pd.Timestamp:
    """The last COMPLETE day to analyse: the last day with data, but never today
    (today is still in progress)."""
    last = pd.Timestamp(last_data_day).normalize()
    today = pd.Timestamp(today_local).normalize()
    return last if last < today else today - timedelta(days=1)


def _stale_prefix(end_day, today_local) -> str:
    days = (pd.Timestamp(today_local).normalize() - pd.Timestamp(end_day).normalize()).days
    if days > STALE_NOTE_AFTER_DAYS:
        return f"Latest sales data is from {pd.Timestamp(end_day).date().isoformat()} ({days} days ago). "
    return ""


def _daily_totals(df: pd.DataFrame, start, end) -> pd.Series:
    idx = pd.date_range(start, end, freq="D")
    if df.empty:
        return pd.Series(0.0, index=idx)
    return df.groupby("day")["grand_total"].sum().reindex(idx, fill_value=0.0).astype(float)


def build_insights(sales: pd.DataFrame, items: pd.DataFrame, end_day, today_local, exclusion_info: dict | None = None) -> list[dict]:
    """PURE: `sales` has [sale_id, customer_id, day, grand_total]; optional `local_hour`
    for hourly staffing insights; `items` has [product_id, name, day, subtotal]."""
    exclusion_info = exclusion_info or {"excludedCount": 0, "excludedAmount": 0.0}
    note = data_quality.describe_exclusion(exclusion_info)
    stale = _stale_prefix(end_day, today_local)

    end_day = pd.Timestamp(end_day).normalize()
    cur_start = end_day - timedelta(days=WINDOW_DAYS - 1)
    prev_end = cur_start - timedelta(days=1)
    prev_start = prev_end - timedelta(days=WINDOW_DAYS - 1)
    period_end = end_day + timedelta(days=1)

    current = sales[(sales["day"] >= cur_start) & (sales["day"] <= end_day)] if not sales.empty else sales
    previous = sales[(sales["day"] >= prev_start) & (sales["day"] <= prev_end)] if not sales.empty else sales

    rows: list[dict] = []
    rows += _sales_trend_insight(current, cur_start, end_day, period_end, stale, note)
    rows += _peak_hours_insight(current, cur_start, period_end, stale)
    rows += _revenue_analysis_insight(current, previous, cur_start, period_end, stale, note)
    rows += _customer_behavior_insight(current, previous, cur_start, period_end, stale)
    rows += _product_performance_insight(items, cur_start, end_day, prev_start, prev_end, period_end, stale)
    return rows


def generate() -> dict:
    run = registry.start_run(MODEL_NAME, params={"windowDays": WINDOW_DAYS})

    try:
        now = now_utc()
        today_local = data_quality.to_store_local([now], settings.STORE_TIMEZONE).iloc[0].normalize()
        since = now - timedelta(days=settings.FORECAST_LOOKBACK_DAYS)

        raw_sales = read_sql_df(
            "SELECT id AS sale_id, customer_id, sale_date, grand_total FROM sales WHERE status = 'COMPLETED' AND sale_date >= :since",
            {"since": since},
        )
        rows: list[dict] = []
        info = {"excludedCount": 0, "excludedAmount": 0.0}
        if not raw_sales.empty:
            raw_sales["grand_total"] = raw_sales["grand_total"].astype(float)
            excluded_ids = data_quality.load_excluded_sale_ids()
            clean, info = data_quality.filter_excluded(raw_sales, "sale_id", excluded_ids, amount_col="grand_total")
            if not clean.empty:
                clean = clean.copy()
                local_ts = data_quality.to_store_local(clean["sale_date"].values, settings.STORE_TIMEZONE)
                clean["day"] = local_ts.dt.normalize().values
                clean["local_hour"] = local_ts.dt.hour.values
                end_day = anchor_end_day(clean["day"].max(), today_local)

                raw_items = read_sql_df(
                    """
                    SELECT si.sale_id, si.product_id, p.name, s.sale_date, si.subtotal
                    FROM sale_items si
                    JOIN sales s ON s.id = si.sale_id
                    JOIN products p ON p.id = si.product_id
                    WHERE s.status = 'COMPLETED' AND s.sale_date >= :since
                    """,
                    {"since": since},
                )
                items = pd.DataFrame({"product_id": [], "name": [], "day": [], "subtotal": []})
                if not raw_items.empty:
                    raw_items = raw_items[~raw_items["sale_id"].isin(excluded_ids)].copy()
                    raw_items["subtotal"] = raw_items["subtotal"].astype(float)
                    raw_items["day"] = data_quality.to_store_local(raw_items["sale_date"].values, settings.STORE_TIMEZONE).dt.normalize().values
                    items = raw_items[["product_id", "name", "day", "subtotal"]]
                rows = build_insights(clean[["sale_id", "customer_id", "day", "local_hour", "grand_total"]], items, end_day, today_local, info)

        _replace_insights(rows)

        metrics = {"insightsGenerated": len(rows), "excludedAnomalousSales": info.get("excludedCount", 0)}
        registry.complete_run(run["id"], metrics=metrics, training_rows=len(raw_sales))
        logger.info(f"[business_insights] {metrics}")
        return metrics
    except Exception as exc:  # noqa: BLE001
        registry.fail_run(run["id"], str(exc))
        raise


def _peak_hours_insight(current: pd.DataFrame, cur_start, period_end, stale: str) -> list[dict]:
    """Summarizes busiest store-local hours and staffing guidance when hour timestamps exist."""
    if len(current) == 0 or "local_hour" not in current.columns:
        return []
    valid = current.dropna(subset=["local_hour"])
    if valid.empty:
        return []
    hourly = valid.groupby("local_hour")["grand_total"].agg(["sum", "count"]).sort_values("sum", ascending=False)
    total_rev = float(hourly["sum"].sum())
    if hourly.empty or total_rev <= 0:
        return []

    top_hours = hourly.head(2)
    peak_hour = int(top_hours.index[0])
    top_share = (float(top_hours["sum"].sum()) / total_rev) * 100.0
    hour_labels = ", ".join(f"{int(h):02d}:00-{int(h):02d}:59" for h in top_hours.index)

    tz_label = "store hours" if settings.STORE_TIMEZONE.upper() == "UTC" else f"store-local ({settings.STORE_TIMEZONE})"
    return [_insight(
        title="Peak hours & staffing recommendation",
        insight_type="SALES_TREND",
        description=(
            f"{stale}Peak demand ({tz_label}) occurs around {hour_labels}, "
            f"accounting for {top_share:.1f}% of revenue across the window. "
            f"Ensure maximum cashier coverage and shelf replenishment ahead of {peak_hour:02d}:00."
        ),
        metric_value=round(float(top_share), 2),
        period_start=cur_start,
        period_end=period_end,
    )]


def _sales_trend_insight(current, cur_start, end_day, period_end, stale, note) -> list[dict]:
    daily = _daily_totals(current, cur_start, end_day)
    if len(current) == 0 or (daily > 0).sum() < MIN_TREND_DAYS:
        return []
    capped, clipped = core.winsorize_series(daily)
    x = np.arange(len(capped))
    slope, _ = np.polyfit(x, capped.values, 1)
    avg = float(capped.values.mean()) or 1.0
    pct_per_day = (slope / avg) * 100

    direction = "upward" if slope > 0 else ("downward" if slope < 0 else "flat")
    return [_insight(
        title=f"Sales trend is {direction}",
        insight_type="SALES_TREND",
        description=(
            f"{stale}Daily revenue has been trending {direction} over the last {WINDOW_DAYS} days, "
            f"changing by roughly {pct_per_day:.2f}% per day on average (daily average: PKR {avg:,.2f})."
            + note
        ),
        metric_value=round(float(pct_per_day), 2),
        period_start=cur_start, period_end=period_end,
    )]


def _revenue_analysis_insight(current, previous, cur_start, period_end, stale, note) -> list[dict]:
    if len(current) == 0:
        return []
    current_total = float(current["grand_total"].sum())
    previous_total = float(previous["grand_total"].sum()) if len(previous) else 0.0

    if previous_total > 0:
        change_pct = (current_total - previous_total) / previous_total * 100
        text = (
            f"Revenue over the last {WINDOW_DAYS} days was PKR {current_total:,.2f}, "
            f"{'up' if change_pct >= 0 else 'down'} {abs(change_pct):.1f}% compared to the "
            f"prior {WINDOW_DAYS}-day period (PKR {previous_total:,.2f})."
        )
        metric = round(change_pct, 2)
    else:
        text = (
            f"Revenue over the last {WINDOW_DAYS} days was PKR {current_total:,.2f}. "
            f"There were no sales in the prior {WINDOW_DAYS}-day period, so no comparison is available."
        )
        metric = None

    return [_insight(
        title="Revenue vs. previous period",
        insight_type="REVENUE_ANALYSIS",
        description=stale + text + note,
        metric_value=metric,
        period_start=cur_start, period_end=period_end,
    )]


def _customer_behavior_insight(current, previous, cur_start, period_end, stale) -> list[dict]:
    if len(current) == 0:
        return []
    current_customers = current.dropna(subset=["customer_id"])
    if current_customers.empty:
        return []

    aov_current = float(current["grand_total"].mean())
    purchase_counts = current_customers.groupby("customer_id").size()
    repeat_rate = float((purchase_counts >= 2).mean() * 100)

    if len(previous) and float(previous["grand_total"].mean()) > 0:
        aov_previous = float(previous["grand_total"].mean())
        aov_change = (aov_current - aov_previous) / aov_previous * 100
        aov_text = f"Average order value is PKR {aov_current:,.2f} ({'up' if aov_change >= 0 else 'down'} {abs(aov_change):.1f}% vs. the prior period). "
    else:
        aov_text = f"Average order value is PKR {aov_current:,.2f} (no prior period to compare). "

    return [_insight(
        title="Customer purchasing behavior",
        insight_type="CUSTOMER_BEHAVIOR",
        description=(
            stale + aov_text
            + f"{repeat_rate:.1f}% of customers who purchased in the last {WINDOW_DAYS} days made 2 or more purchases."
        ),
        metric_value=round(repeat_rate, 2),
        period_start=cur_start, period_end=period_end,
    )]


def _product_performance_insight(items, cur_start, end_day, prev_start, prev_end, period_end, stale) -> list[dict]:
    if items is None or len(items) == 0:
        return []
    cur = items[(items["day"] >= cur_start) & (items["day"] <= end_day)]
    prev = items[(items["day"] >= prev_start) & (items["day"] <= prev_end)]
    if cur.empty:
        return []

    current = cur.groupby(["product_id", "name"])["subtotal"].sum()
    previous = prev.groupby(["product_id", "name"])["subtotal"].sum()
    merged = pd.DataFrame({"current": current}).join(pd.DataFrame({"previous": previous}), how="left").fillna(0)
    top = merged.sort_values("current", ascending=False).head(1)
    (product_id, name), row = list(top.iterrows())[0]

    if row["previous"] > 0:
        growth = (row["current"] - row["previous"]) / row["previous"] * 100
        trend_text = f"{'up' if growth >= 0 else 'down'} {abs(growth):.1f}% vs. the prior period."
    else:
        trend_text = "with no sales of it in the prior period to compare against."

    return [_insight(
        title=f"Top performing product: {name}",
        insight_type="PRODUCT_PERFORMANCE",
        description=f"{stale}{name} generated PKR {row['current']:,.2f} in revenue over the last {WINDOW_DAYS} days, {trend_text}",
        metric_value=round(float(row["current"]), 2),
        period_start=cur_start, period_end=period_end,
    )]


def _insight(*, title, insight_type, description, metric_value, period_start, period_end) -> dict:
    now = now_utc()
    return {
        "id": new_id(),
        "title": title,
        "type": insight_type,
        "description": description,
        "metric_value": metric_value,
        "period_start": pd.Timestamp(period_start).to_pydatetime(),
        "period_end": pd.Timestamp(period_end).to_pydatetime(),
        "generated_at": now,
        "created_at": now,
        "updated_at": now,
    }


def _replace_insights(rows: list[dict]) -> None:
    """DELETE + INSERT in one transaction (all-or-nothing). Values are bound
    through an expanding parameter - nothing is interpolated into the SQL."""
    with transaction() as conn:
        execute(
            "DELETE FROM business_insights WHERE type IN :types",
            {"types": list(MANAGED_TYPES)},
            expanding=("types",),
            conn=conn,
        )
        if rows:
            execute(
                """
                INSERT INTO business_insights
                    (id, title, type, description, metric_value, period_start, period_end,
                     generated_at, created_at, updated_at)
                VALUES
                    (:id, :title, :type, :description, :metric_value, :period_start, :period_end,
                     :generated_at, :created_at, :updated_at)
                """,
                rows,
                conn=conn,
            )
