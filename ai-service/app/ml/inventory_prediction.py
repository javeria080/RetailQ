"""
RETAILQ AI Service - Inventory Prediction
For every ACTIVE product with an inventory record: forecasts unit demand over
the next N days, then derives safety stock / reorder point (classic inventory
formulas) and days-of-stock-remaining.

Consistency fixes over the earlier version (all unit-tested):

  * ONE demand window for every product. A product's daily series now always
    runs from its first sale (or at least MIN_VELOCITY_WINDOW_DAYS back) up to
    the END OF THE DATA - the old code averaged only between a product's own
    first and last sale, so "5 units sold once, 10 days ago" looked like
    5 units/day, and a product that stopped selling kept its old velocity.
  * Days are STORE-LOCAL days (not UTC) and unreviewed HIGH/CRITICAL anomalous
    sales are excluded, so one mistyped quantity cannot trigger a false reorder.
  * An ML demand model is only used with enough history (MIN_ML_DAYS); shorter
    series use the weekday-average baseline / mean. Daily outliers are capped.
  * Stock status uses the same definition as the dashboard & reports:
        out of stock  = quantity <= 0
        low stock     = 0 < quantity <= reorder level
  * Forecast rows and alert insights are replaced in ONE transaction.

Results land in the existing tables:
  - `forecasts` (INVENTORY_FORECAST): one row per product, predicted units over the horizon.
  - `business_insights` (INVENTORY_ALERT): one row per product at/below its reorder point.
"""
from __future__ import annotations

from datetime import timedelta

import numpy as np
import pandas as pd

from app.config import settings
from app.db import execute, new_id, now_utc, read_sql_df, transaction
from app.logger import logger
from app.ml import data_quality, forecasting_core as core, registry

MODEL_NAME = "inventory_prediction"
LEAD_TIME_DAYS = 7
SERVICE_LEVEL_Z = 1.65  # ~95% service level
MIN_VELOCITY_WINDOW_DAYS = 28
MIN_ML_DAYS = core.MIN_XGB_ROWS


# ----------------------------------------------------------------------------
# Pure helpers (unit-tested)
# ----------------------------------------------------------------------------
OVERSTOCK_DAYS_COVER = 60.0


def stock_status(quantity, reorder_level) -> str:
    """The single stock-status definition shared with the dashboard/reports."""
    q = float(quantity or 0)
    if q <= 0:
        return "OUT_OF_STOCK"
    if q <= float(reorder_level or 0):
        return "LOW"
    return "OK"


def evaluate_overstock(current_qty: float, reorder_level: float, predicted_demand: float, mean_daily: float) -> tuple[bool, dict]:
    """Detects excess or slow-moving inventory strictly above healthy safety stock."""
    qty = float(current_qty or 0)
    r_lvl = max(float(reorder_level or 0), 0.0)
    pred = max(float(predicted_demand or 0), 0.0)
    daily = max(float(mean_daily or 0), 0.0)

    healthy_min = max(r_lvl, pred)
    if qty <= max(healthy_min, 1.0):
        return False, {}

    threshold = max(r_lvl * 3.0, pred * 4.0)
    days_cover = (qty / daily) if daily > 0 else None

    overstock_by_qty = threshold > 0 and qty > threshold
    overstock_by_cover = days_cover is not None and days_cover > OVERSTOCK_DAYS_COVER and qty > max(r_lvl * 2.0, 10.0)
    slow_or_dead = daily == 0 and qty > max(r_lvl * 3.0, 30.0)

    if not (overstock_by_qty or overstock_by_cover or slow_or_dead):
        return False, {}

    recommended_target = max(r_lvl * 2.0, pred * 2.0, 10.0)
    excess_units = max(1, round(qty - recommended_target))
    return True, {
        "threshold": threshold,
        "daysCover": round(days_cover, 1) if days_cover is not None else None,
        "excessUnits": excess_units,
        "slowMoving": slow_or_dead or (days_cover is not None and days_cover > OVERSTOCK_DAYS_COVER),
    }


def build_product_series(demand_df: pd.DataFrame, product_id: str, window_start, window_end) -> pd.Series:
    """Continuous daily units for one product over a window that always ends at
    `window_end` (the end of the data) and spans >= MIN_VELOCITY_WINDOW_DAYS."""
    sub = demand_df[demand_df["product_id"] == product_id]
    if sub.empty:
        return pd.Series(dtype=float)
    window_end = pd.Timestamp(window_end).normalize()
    first_sale = sub["ds"].min()
    start = min(first_sale, window_end - timedelta(days=MIN_VELOCITY_WINDOW_DAYS - 1))
    start = max(start, pd.Timestamp(window_start).normalize())
    idx = pd.date_range(start, window_end, freq="D")
    daily = sub.groupby("ds")["units"].sum()
    return daily.reindex(idx, fill_value=0.0).astype(float).rename_axis("ds")


def forecast_units(series: pd.Series, horizon_days: int) -> tuple[np.ndarray, str]:
    """Returns (daily predicted units, method). ML only with enough history and
    only if it actually works; otherwise baseline / mean. Never raises for a
    non-empty series."""
    capped, _ = core.winsorize_series(series)
    if len(capped) >= MIN_ML_DAYS:
        try:
            return core.xgb_forecast(capped, horizon_days), core.METHOD_XGBOOST
        except Exception as exc:  # noqa: BLE001 - missing xgboost etc.: fall back, never fail the whole run
            logger.warning(f"[inventory_prediction] ML demand model unavailable ({exc}); using baseline")
    if len(capped) >= 14:
        return core.baseline_forecast(capped, horizon_days), core.METHOD_BASELINE
    return np.full(horizon_days, float(capped.mean())), "mean"


def demand_confidence(history_days: int, nonzero_days: int, method: str) -> float:
    if method == core.METHOD_XGBOOST:
        return round(min(90.0, 40.0 + history_days * 0.2), 2)
    if history_days >= 14:
        density = nonzero_days / max(history_days, 1)
        return round(min(70.0, 30.0 + history_days * 0.5 * (0.5 + density)), 2)
    return round(min(45.0, 15.0 + history_days * 2), 2)


# ----------------------------------------------------------------------------
# Data loading
# ----------------------------------------------------------------------------
def _load_product_daily_demand(lookback_days: int = 180) -> tuple[pd.DataFrame, dict, pd.Timestamp | None]:
    """Returns (df[product_id, ds, units] by store-local day, exclusion info, data_end)."""
    since = now_utc() - timedelta(days=lookback_days)
    raw = read_sql_df(
        """
        SELECT si.product_id, s.id AS sale_id, s.sale_date, SUM(si.quantity) AS units
        FROM sale_items si
        JOIN sales s ON s.id = si.sale_id
        WHERE s.status = 'COMPLETED' AND s.sale_date >= :since
        GROUP BY si.product_id, s.id, s.sale_date
        """,
        {"since": since},
    )
    if raw.empty:
        return pd.DataFrame({"product_id": [], "ds": [], "units": []}), {"excludedCount": 0, "excludedAmount": 0.0}, None

    raw["units"] = raw["units"].astype(float)
    clean, info = data_quality.filter_excluded(raw, "sale_id", data_quality.load_excluded_sale_ids(), amount_col="units")
    if clean.empty:
        return pd.DataFrame({"product_id": [], "ds": [], "units": []}), info, None

    local = data_quality.to_store_local(clean["sale_date"].values, settings.STORE_TIMEZONE)
    df = pd.DataFrame({"product_id": clean["product_id"].values, "ds": local.dt.normalize().values, "units": clean["units"].values})
    df = df.groupby(["product_id", "ds"], as_index=False)["units"].sum()
    return df, info, pd.Timestamp(df["ds"].max())


def _load_active_products_with_inventory() -> pd.DataFrame:
    return read_sql_df(
        """
        SELECT p.id AS product_id, p.name, i.quantity, i.reorder_level, i.reorder_quantity
        FROM products p
        JOIN inventory i ON i.product_id = p.id
        WHERE p.is_active = true
        """
    )


# ----------------------------------------------------------------------------
# Run
# ----------------------------------------------------------------------------
def train_and_predict(horizon_days: int | None = None) -> dict:
    """Inventory prediction is cheap enough per-product that train and predict
    happen together in one run."""
    horizon_days = horizon_days or settings.INVENTORY_FORECAST_HORIZON_DAYS
    run = registry.start_run(MODEL_NAME, params={"horizon_days": horizon_days})

    try:
        lookback = 180
        demand_df, info, data_end = _load_product_daily_demand(lookback)
        products = _load_active_products_with_inventory()
        window_start = now_utc() - timedelta(days=lookback)

        forecast_rows, insight_rows = [], []
        products_forecasted = products_at_risk = products_overstocked = ml_products = 0
        now = now_utc()

        if data_end is not None:
            for _, product in products.iterrows():
                current_qty = max(float(product["quantity"] or 0), 0.0)
                db_reorder_level = float(product["reorder_level"] or 0)
                series = build_product_series(demand_df, product["product_id"], window_start, data_end)
                if len(series) == 0:
                    # Still alert on already low/out-of-stock active products even with 0 recent sales.
                    if current_qty <= db_reorder_level:
                        products_at_risk += 1
                        status = stock_status(current_qty, db_reorder_level)
                        recommended_qty = max(round(db_reorder_level - current_qty), int(product["reorder_quantity"] or 0))
                        insight_rows.append({
                            "id": new_id(),
                            "title": f"Reorder recommended: {product['name']}",
                            "type": "INVENTORY_ALERT",
                            "description": (
                                f"{product['name']} has {current_qty:.0f} units on hand and "
                                f"{'is out of stock' if status == 'OUT_OF_STOCK' else 'is at or below reorder level'}. "
                                f"No recent sales velocity recorded. Recommended reorder quantity: {recommended_qty} units."
                            ),
                            "metric_value": round(current_qty, 2),
                            "period_start": now,
                            "period_end": now + timedelta(days=horizon_days),
                            "generated_at": now,
                            "created_at": now,
                            "updated_at": now,
                        })
                    else:
                        is_excess, excess_info = evaluate_overstock(current_qty, db_reorder_level, 0.0, 0.0)
                        if is_excess:
                            products_overstocked += 1
                            insight_rows.append({
                                "id": new_id(),
                                "title": f"Overstock alert: {product['name']}",
                                "type": "INVENTORY_OVERSTOCK",
                                "description": (
                                    f"{product['name']} has {current_qty:.0f} units on hand with no recent sales velocity "
                                    f"(above 3x reorder threshold {db_reorder_level * 3:.0f}). "
                                    f"Slow-moving excess of ~{excess_info['excessUnits']} units — consider markdowns or holding reorders."
                                ),
                                "metric_value": round(current_qty, 2),
                                "period_start": now,
                                "period_end": now + timedelta(days=horizon_days),
                                "generated_at": now,
                                "created_at": now,
                                "updated_at": now,
                            })
                    continue

                predicted_units, method = forecast_units(series, horizon_days)
                ml_products += 1 if method == core.METHOD_XGBOOST else 0
                mean_daily = float(series.mean())
                std_daily = float(series.std(ddof=0)) if len(series) > 1 else mean_daily * 0.5
                confidence = demand_confidence(len(series), int((series > 0).sum()), method)

                total_predicted_demand = float(np.sum(predicted_units))
                safety_stock = SERVICE_LEVEL_Z * std_daily * np.sqrt(LEAD_TIME_DAYS)
                reorder_point = mean_daily * LEAD_TIME_DAYS + safety_stock
                days_of_stock = (current_qty / mean_daily) if mean_daily > 0 else None

                forecast_rows.append({
                    "id": new_id(),
                    "type": "INVENTORY_FORECAST",
                    "product_id": product["product_id"],
                    "period_start": now,
                    "period_end": now + timedelta(days=horizon_days),
                    "predicted_value": round(total_predicted_demand, 2),
                    "confidence_score": confidence,
                    "generated_at": now,
                    "created_at": now,
                    "updated_at": now,
                })
                products_forecasted += 1

                effective_reorder_point = max(reorder_point, db_reorder_level)
                if current_qty <= effective_reorder_point:
                    products_at_risk += 1
                    recommended_qty = max(
                        round(max(effective_reorder_point, total_predicted_demand) - current_qty),
                        int(product["reorder_quantity"] or 0),
                    )
                    status = stock_status(current_qty, db_reorder_level)
                    if status == "OUT_OF_STOCK":
                        stockout_note = "is out of stock"
                    elif days_of_stock is not None:
                        stockout_note = f"is projected to stock out in {days_of_stock:.1f} days"
                    else:
                        stockout_note = "has no recent sales velocity to project a stockout date"
                    insight_rows.append({
                        "id": new_id(),
                        "title": f"Reorder recommended: {product['name']}",
                        "type": "INVENTORY_ALERT",
                        "description": (
                            f"{product['name']} has {current_qty:.0f} units on hand and {stockout_note}. "
                            f"Predicted demand over the next {horizon_days} days is "
                            f"{total_predicted_demand:.0f} units (average {mean_daily:.1f}/day over the last "
                            f"{len(series)} days). Recommended reorder quantity: {recommended_qty} units."
                            + data_quality.describe_exclusion(info)
                        ),
                        "metric_value": round(current_qty, 2),
                        "period_start": now,
                        "period_end": now + timedelta(days=horizon_days),
                        "generated_at": now,
                        "created_at": now,
                        "updated_at": now,
                    })
                else:
                    is_excess, excess_info = evaluate_overstock(
                        current_qty, effective_reorder_point, total_predicted_demand, mean_daily
                    )
                    if is_excess:
                        products_overstocked += 1
                        cover_text = (
                            f"~{excess_info['daysCover']:.0f} days of stock at {mean_daily:.1f}/day"
                            if excess_info.get("daysCover") is not None
                            else "low/zero recent velocity"
                        )
                        insight_rows.append({
                            "id": new_id(),
                            "title": f"Overstock alert: {product['name']}",
                            "type": "INVENTORY_OVERSTOCK",
                            "description": (
                                f"{product['name']} has {current_qty:.0f} units on hand ({cover_text}), "
                                f"far exceeding predicted {horizon_days}-day demand ({total_predicted_demand:.0f} units). "
                                f"Estimated excess stock: ~{excess_info['excessUnits']} units — pause reorders or run promotions."
                            ),
                            "metric_value": round(current_qty, 2),
                            "period_start": now,
                            "period_end": now + timedelta(days=horizon_days),
                            "generated_at": now,
                            "created_at": now,
                            "updated_at": now,
                        })

        _replace_inventory_outputs(forecast_rows, insight_rows)

        stale_days = (
            max((data_quality.to_store_local([now], settings.STORE_TIMEZONE).iloc[0].normalize() - data_end).days, 0)
            if data_end is not None else None
        )
        metrics = {
            "productsForecasted": products_forecasted,
            "productsAtRisk": products_at_risk,
            "productsOverstocked": products_overstocked,
            "mlForecastedProducts": ml_products,
            "horizonDays": horizon_days,
            "dataEnd": data_end.date().isoformat() if data_end is not None else None,
            "staleDays": stale_days,
            "excludedAnomalousSales": info.get("excludedCount", 0),
        }
        registry.complete_run(run["id"], metrics=metrics, training_rows=len(demand_df))
        logger.info(f"[inventory_prediction] {metrics}")
        return metrics
    except Exception as exc:  # noqa: BLE001
        registry.fail_run(run["id"], str(exc))
        raise


def _replace_inventory_forecasts(rows: list[dict], conn=None) -> None:
    execute("DELETE FROM forecasts WHERE type = 'INVENTORY_FORECAST'", conn=conn)
    if rows:
        execute(
            """
            INSERT INTO forecasts
                (id, type, product_id, period_start, period_end, predicted_value,
                 confidence_score, generated_at, created_at, updated_at)
            VALUES
                (:id, :type, :product_id, :period_start, :period_end, :predicted_value,
                 :confidence_score, :generated_at, :created_at, :updated_at)
            """,
            rows,
            conn=conn,
        )


def _replace_inventory_alerts(rows: list[dict], conn=None) -> None:
    execute("DELETE FROM business_insights WHERE type IN ('INVENTORY_ALERT', 'INVENTORY_OVERSTOCK')", conn=conn)
    if rows:
        clean_rows = [{k: v for k, v in row.items() if k != "_product_id"} for row in rows]
        execute(
            """
            INSERT INTO business_insights
                (id, title, type, description, metric_value, period_start, period_end,
                 generated_at, created_at, updated_at)
            VALUES
                (:id, :title, :type, :description, :metric_value, :period_start, :period_end,
                 :generated_at, :created_at, :updated_at)
            """,
            clean_rows,
            conn=conn,
        )


def _replace_inventory_outputs(forecast_rows: list[dict], insight_rows: list[dict]) -> None:
    """Both tables change together or not at all."""
    with transaction() as conn:
        _replace_inventory_forecasts(forecast_rows, conn=conn)
        _replace_inventory_alerts(insight_rows, conn=conn)
