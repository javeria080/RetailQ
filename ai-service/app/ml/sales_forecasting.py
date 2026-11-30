"""
RETAILQ AI Service - Sales Forecasting (I/O wrapper)

Forecasts daily revenue (or one product's daily unit demand). All of the
modelling lives in `forecasting_core.py` (pure, unit-tested); this module only:

  * loads the sales history from MySQL (fresh on EVERY run - there is no stale
    pickled history any more), grouped by STORE-LOCAL day, with unreviewed
    HIGH/CRITICAL anomalous sales excluded (see data_quality.py);
  * runs the Prophet + XGBoost -> historical-baseline pipeline;
  * records real holdout accuracy metrics (MAE / RMSE / WAPE / sMAPE / bias for
    every model AND the baseline) in the `ml_models` registry;
  * replaces the stored forecast rows ATOMICALLY (DELETE + INSERT in a single
    transaction, so a failed insert can no longer wipe the existing forecasts).

Results go to the EXISTING `forecasts` table (SALES_FORECAST for revenue,
DEMAND_FORECAST for a single product), one row per future day.
"""
from __future__ import annotations

import threading
import time
from datetime import timedelta

import pandas as pd

from app.config import settings
from app.db import execute, new_id, now_utc, read_sql_df, transaction
from app.logger import logger
from app.ml import data_quality, forecasting_core as core, registry

MODEL_NAME = "sales_forecast"
RESULT_CACHE_TTL_SECONDS = 600

# The backend calls train() then predict() back to back; the first run's result is
# reused (keyed by product + a fingerprint of the data) so Prophet isn't fitted twice.
_cache: dict = {}
_cache_lock = threading.Lock()


def _model_key(product_id: str | None) -> str:
    return f"{MODEL_NAME}:{product_id}" if product_id else MODEL_NAME


def _load_sales_rows(product_id: str | None) -> pd.DataFrame:
    since = now_utc() - timedelta(days=settings.FORECAST_LOOKBACK_DAYS)
    if product_id:
        return read_sql_df(
            """
            SELECT s.id AS sale_id, s.sale_date, SUM(si.quantity) AS y
            FROM sale_items si
            JOIN sales s ON s.id = si.sale_id
            WHERE s.status = 'COMPLETED' AND si.product_id = :product_id AND s.sale_date >= :since
            GROUP BY s.id, s.sale_date
            """,
            {"product_id": product_id, "since": since},
        )
    return read_sql_df(
        """
        SELECT s.id AS sale_id, s.sale_date, s.grand_total AS y
        FROM sales s
        WHERE s.status = 'COMPLETED' AND s.sale_date >= :since
        """,
        {"since": since},
    )


def _load_daily_sales(product_id: str | None = None) -> tuple[pd.DataFrame, dict]:
    """Returns (df[ds, y] with one row per STORE-LOCAL calendar day, exclusion info)."""
    rows = _load_sales_rows(product_id)
    if rows.empty:
        return pd.DataFrame({"ds": [], "y": []}), {"excludedCount": 0, "excludedAmount": 0.0}

    rows["y"] = rows["y"].astype(float)
    clean, info = data_quality.filter_excluded(
        rows, "sale_id", data_quality.load_excluded_sale_ids(), amount_col="y"
    )
    if clean.empty:
        return pd.DataFrame({"ds": [], "y": []}), info

    local = data_quality.to_store_local(clean["sale_date"].values, settings.STORE_TIMEZONE)
    daily = (
        pd.DataFrame({"ds": local.dt.normalize().values, "y": clean["y"].values})
        .groupby("ds", as_index=False)["y"]
        .sum()
    )
    return daily, info


def _flatten_metrics(result: dict, info: dict) -> dict:
    selected = result["selectedMetrics"] or {}
    per_model = {
        name: {k: v for k, v in m.items() if k in ("mae", "rmse", "wape", "smape", "bias", "n")}
        for name, m in result["metrics"].items()
    }
    metrics = {
        "method": result["method"],
        "usedFallback": result["usedFallback"],
        "fallbackChain": result["fallbackChain"],
        "confidence": result["confidence"],
        "mae": selected.get("mae"),
        "rmse": selected.get("rmse"),
        "wape": selected.get("wape"),
        "smape": selected.get("smape"),
        "mape": selected.get("mape"),
        "bias": selected.get("bias"),
        "baseline": per_model.get(core.METHOD_BASELINE),
        "models": per_model,
        "modelErrors": result["modelErrors"],
        "holdoutDays": result["holdoutDays"],
        "folds": result["folds"],
        "trainingDays": result["trainingDays"],
        "trainedThrough": result["trainedThrough"],
        "staleDays": result["staleDays"],
        "clippedDays": result["clippedDays"],
        "excludedAnomalousSales": info.get("excludedCount", 0),
        "excludedAnomalousAmount": info.get("excludedAmount", 0.0),
        "warnings": result["warnings"],
    }
    if "xgboost" in per_model:
        metrics["xgboostMae"] = per_model["xgboost"].get("mae")
    return metrics


def _compute(product_id: str | None, horizon_days: int):
    """Returns (result, exclusion_info, series, from_cache)."""
    daily, info = _load_daily_sales(product_id)
    if len(daily) < settings.MIN_TRAINING_ROWS:
        raise ValueError(
            f"Not enough daily sales history to train (have {len(daily)} days, "
            f"need >= {settings.MIN_TRAINING_ROWS}). Import more sales data first."
        )
    series = core.prepare_daily_series(daily)
    today = data_quality.to_store_local([now_utc()], settings.STORE_TIMEZONE).iloc[0].date()

    fingerprint = (
        product_id, horizon_days, len(series), str(series.index.max().date()), round(float(series.sum()), 2), today,
    )
    with _cache_lock:
        hit = _cache.get(fingerprint)
        if hit and hit[0] > time.time():
            return hit[1], info, series, True

    result = core.run_forecast(series, horizon_days, today=today)
    with _cache_lock:
        _cache[fingerprint] = (time.time() + RESULT_CACHE_TTL_SECONDS, result)
        if len(_cache) > 16:
            oldest = next(iter(_cache))
            if oldest != fingerprint:
                _cache.pop(oldest, None)
    return result, info, series, False


def _register(product_id: str | None, horizon_days: int, result: dict, info: dict, series_len: int) -> dict:
    run = registry.start_run(_model_key(product_id), params={"product_id": product_id, "horizon_days": horizon_days})
    metrics = _flatten_metrics(result, info)
    registry.complete_run(run["id"], metrics=metrics, training_rows=series_len)
    return {"modelName": _model_key(product_id), "version": run["version"], "metrics": metrics}


def train(product_id: str | None = None) -> dict:
    """Backtests all models + the baseline on the current data and records the
    outcome (selected method, real accuracy metrics, warnings) in the registry.
    Forecast rows are written by `generate_forecast()`."""
    horizon = settings.SALES_FORECAST_HORIZON_DAYS
    run = registry.start_run(_model_key(product_id), params={"product_id": product_id, "horizon_days": horizon})
    try:
        result, info, series, _ = _compute(product_id, horizon)
        metrics = _flatten_metrics(result, info)
        registry.complete_run(run["id"], metrics=metrics, training_rows=len(series))
        summary = {"modelName": _model_key(product_id), "version": run["version"], "metrics": metrics}
        logger.info(
            f"[sales_forecasting] trained {summary['modelName']}@{summary['version']} method={result['method']} "
            f"wape={result['selectedMetrics'].get('wape')} days={len(series)} errors={result.get('modelErrors')}"
        )
        return summary
    except Exception as exc:  # noqa: BLE001
        registry.fail_run(run["id"], str(exc))
        raise


def generate_forecast(product_id: str | None = None, horizon_days: int | None = None) -> list[dict]:
    """Runs the pipeline on FRESH data (reusing a just-computed train() result),
    stores one `forecasts` row per future day, and returns the rows."""
    horizon_days = horizon_days or settings.SALES_FORECAST_HORIZON_DAYS
    result, info, series, from_cache = _compute(product_id, horizon_days)
    if not from_cache:
        # predict() was called without a matching train(): record this run so the
        # registry always describes the model that produced the stored rows.
        _register(product_id, horizon_days, result, info, len(series))

    forecast_type = "DEMAND_FORECAST" if product_id else "SALES_FORECAST"
    now = now_utc()
    lower_vals = result.get("lower") or result["values"]
    upper_vals = result.get("upper") or result["values"]
    rows = []
    for i, (ds, value, lo, hi) in enumerate(zip(result["dates"], result["values"], lower_vals, upper_vals)):
        confidence = max(20.0, result["confidence"] - 0.3 * i)  # fades gently with distance
        rows.append({
            "id": new_id(),
            "type": forecast_type,
            "product_id": product_id,
            "period_start": pd.Timestamp(ds).to_pydatetime(),
            "period_end": pd.Timestamp(ds).to_pydatetime(),
            "predicted_value": round(float(value), 2),
            "lower_bound": round(float(lo), 2),
            "upper_bound": round(float(hi), 2),
            "confidence_score": round(confidence, 2),
            "generated_at": now,
            "created_at": now,
            "updated_at": now,
        })

    _replace_forecasts(forecast_type, product_id, rows)
    logger.info(f"[sales_forecasting] stored {len(rows)} forecast rows ({forecast_type}, method={result['method']})")
    return rows


def _replace_forecasts(forecast_type: str, product_id: str | None, rows: list[dict]) -> None:
    """DELETE + INSERT in ONE transaction: the new forecast either fully replaces
    the old one or (on any error) the old one is left untouched."""
    with transaction() as conn:
        execute(
            """
            DELETE FROM forecasts
            WHERE type = :type AND (:product_id IS NULL OR product_id = :product_id)
            """,
            {"type": forecast_type, "product_id": product_id},
            conn=conn,
        )
        if rows:
            execute(
                """
                INSERT INTO forecasts
                    (id, type, product_id, period_start, period_end, predicted_value,
                     lower_bound, upper_bound, confidence_score, generated_at, created_at, updated_at)
                VALUES
                    (:id, :type, :product_id, :period_start, :period_end, :predicted_value,
                     :lower_bound, :upper_bound, :confidence_score, :generated_at, :created_at, :updated_at)
                """,
                rows,
                conn=conn,
            )
