"""
RETAILQ AI Service - Forecasting Core (pure functions, no DB / settings)

Everything numerical about sales forecasting lives here so it can be unit
tested without MySQL, Prophet or XGBoost installed. `sales_forecasting.py`
is the thin I/O wrapper around it.

Fallback chain (highest quality first):

    1. Prophet + XGBoost blend   (both models fitted and backtested)
    2. Prophet only / XGBoost only (whichever one actually works)
    3. Historical baseline       (recent day-of-week averages - always available)

A model is only *used* when its rolling-origin backtest error beats the
baseline's. If Prophet and XGBoost both fail (missing CmdStan, missing
xgboost wheel, too little history ...) the baseline is used and the reason
is returned in `warnings` / `models[...]["error"]` so nothing fails silently.

Accuracy metrics (all computed on genuinely held-out days using the same
multi-step forecasting procedure used for the real forecast - not one-step
lookahead):

    mae, rmse, wape (weighted abs % error), smape, bias, mape (None when the
    actuals contain zeros, where MAPE is undefined)

Outliers: the training series is winsorised (clipped at median + 3.5 robust
sigmas, per weekday, open days only) so one mistyped/anomalous day cannot drag
the forecast. The number of clipped days is reported.
"""
from __future__ import annotations

import logging
import math
import os
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Callable, Dict, List, Optional

import numpy as np
import pandas as pd

_logger = logging.getLogger("retailq.forecasting_core")

LAGS = (1, 7, 14, 28)
METHOD_BLEND = "prophet+xgboost"
METHOD_PROPHET = "prophet"
METHOD_XGBOOST = "xgboost"
METHOD_BASELINE = "baseline"

MIN_PROPHET_ROWS = 30
MIN_XGB_ROWS = 60
MIN_BASELINE_ROWS = 1
MAX_FORECAST_STEPS = 400
# A model must reduce the baseline's holdout WAPE by at least this factor to be selected.
MODEL_MUST_BEAT_BASELINE_BY = 0.98

ModelFn = Callable[[pd.Series, int], np.ndarray]


class ForecastError(ValueError):
    """Raised when not even the baseline can be produced (no usable history)."""


# ----------------------------------------------------------------------------
# Series preparation
# ----------------------------------------------------------------------------
def prepare_daily_series(df: pd.DataFrame) -> pd.Series:
    """`df` has columns ds (date-like) and y (numeric). Returns a continuous
    daily float Series indexed by normalized dates; missing calendar days
    between the first and last observation become 0 (store closed / no sales)."""
    if df is None or len(df) == 0:
        return pd.Series(dtype=float)
    out = pd.DataFrame({"ds": pd.to_datetime(df["ds"]).dt.normalize(), "y": df["y"].astype(float)})
    out = out.groupby("ds", as_index=True)["y"].sum().sort_index()
    full_range = pd.date_range(out.index.min(), out.index.max(), freq="D")
    return out.reindex(full_range, fill_value=0.0).astype(float).rename_axis("ds")


def winsorize_series(series: pd.Series, z: float = 3.5, min_open_days: int = 14) -> tuple[pd.Series, int]:
    """Clips only the UPPER tail of a daily series using robust statistics of
    the open (y > 0) days. Weekly seasonality is respected: when every weekday
    has enough open days, each day is compared with ITS OWN weekday's median
    (so ordinary weekend peaks are never mistaken for outliers); otherwise a
    single global median is used. Threshold = median + z * robust sigma, where
    sigma comes from the median absolute deviation of the residuals (floored at
    5% of the typical level so a very flat series is not over-clipped).
    Returns (series, clipped_days)."""
    open_days = series[series > 0]
    if len(open_days) < min_open_days:
        return series, 0

    dow_all = series.index.dayofweek
    counts = open_days.groupby(open_days.index.dayofweek).size()
    seasonal = len(counts) == 7 and int(counts.min()) >= 4
    if seasonal:
        dow_median = open_days.groupby(open_days.index.dayofweek).median()
        center = pd.Series(dow_median.reindex(dow_all).values, index=series.index)
        resid = open_days - center.reindex(open_days.index)
    else:
        center = pd.Series(float(open_days.median()), index=series.index)
        resid = open_days - float(open_days.median())

    mad = float((resid - resid.median()).abs().median())
    level = float(open_days.median())
    spread = max(1.4826 * mad, 0.05 * level)
    if spread <= 0:
        return series, 0

    upper = center + z * spread
    clipped_mask = series > upper
    n = int(clipped_mask.sum())
    if n == 0:
        return series, 0
    return series.where(~clipped_mask, upper), n


# ----------------------------------------------------------------------------
# Metrics
# ----------------------------------------------------------------------------
def accuracy_metrics(actual, predicted) -> dict:
    a = np.asarray(actual, dtype=float)
    p = np.asarray(predicted, dtype=float)
    n = int(len(a))
    if n == 0 or len(p) != n:
        return {"n": 0, "mae": None, "rmse": None, "wape": None, "smape": None, "mape": None, "bias": None}
    err = p - a
    mae = float(np.mean(np.abs(err)))
    rmse = float(math.sqrt(np.mean(err ** 2)))
    denom = float(np.sum(np.abs(a)))
    wape = float(np.sum(np.abs(err)) / denom) if denom > 0 else None
    sm_den = np.abs(a) + np.abs(p)
    with np.errstate(divide="ignore", invalid="ignore"):
        sm = np.where(sm_den == 0, 0.0, 2.0 * np.abs(err) / sm_den)
    smape = float(np.mean(sm))
    mape = float(np.mean(np.abs(err) / np.abs(a))) if np.all(a != 0) else None
    return {
        "n": n,
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "wape": None if wape is None else round(wape, 4),
        "smape": round(smape, 4),
        "mape": None if mape is None else round(mape, 4),
        "bias": round(float(np.mean(err)), 4),
    }


# ----------------------------------------------------------------------------
# Models
# ----------------------------------------------------------------------------
def baseline_forecast(series: pd.Series, steps: int, weeks: int = 8) -> np.ndarray:
    """Historical baseline: for each future day, the mean of the same weekday
    over the last `weeks` weeks (falls back to the mean of the last 28 days,
    then of everything). Never fails for a non-empty series."""
    if len(series) < MIN_BASELINE_ROWS:
        raise ForecastError("No history available for the baseline forecast")
    recent = series.iloc[-weeks * 7:]
    overall = float(series.iloc[-28:].mean())
    by_dow = recent.groupby(recent.index.dayofweek).mean()
    last = series.index.max()
    out = []
    for step in range(1, steps + 1):
        dow = (last + timedelta(days=step)).dayofweek
        out.append(float(by_dow.get(dow, overall)))
    return np.maximum(np.asarray(out, dtype=float), 0.0)


def _feature_columns() -> List[str]:
    return [f"lag_{lag}" for lag in LAGS] + ["rolling_mean_7", "dow", "day", "month"]


def build_lag_features(series: pd.Series) -> pd.DataFrame:
    df = series.to_frame("y")
    for lag in LAGS:
        df[f"lag_{lag}"] = df["y"].shift(lag)
    df["rolling_mean_7"] = df["y"].shift(1).rolling(7, min_periods=1).mean()
    df["dow"] = df.index.dayofweek
    df["day"] = df.index.day
    df["month"] = df.index.month
    return df


def xgb_forecast(series: pd.Series, steps: int) -> np.ndarray:
    """Recursive multi-step gradient-boosted forecast on lag/calendar features.
    Raises ImportError when xgboost is not installed and ForecastError when
    there is too little history - the caller treats both as 'model unavailable'."""
    if len(series) < MIN_XGB_ROWS:
        raise ForecastError(f"XGBoost needs >= {MIN_XGB_ROWS} days of history (have {len(series)})")
    from xgboost import XGBRegressor  # lazy: heavy optional dependency

    feat = build_lag_features(series).dropna()
    cols = _feature_columns()
    model = XGBRegressor(
        n_estimators=300, max_depth=4, learning_rate=0.05, subsample=0.9, colsample_bytree=0.9, random_state=42
    )
    model.fit(feat[cols], feat["y"])

    history = series.copy()
    preds = []
    for step in range(1, steps + 1):
        ds = series.index.max() + timedelta(days=step)
        row = {}
        for lag in LAGS:
            lag_date = ds - timedelta(days=lag)
            row[f"lag_{lag}"] = float(history.get(lag_date, history.tail(lag).mean()))
        row["rolling_mean_7"] = float(history.tail(7).mean())
        row["dow"], row["day"], row["month"] = ds.dayofweek, ds.day, ds.month
        yhat = max(float(model.predict(pd.DataFrame([row])[cols])[0]), 0.0)
        history.loc[ds] = yhat
        preds.append(yhat)
    return np.asarray(preds, dtype=float)


def _prepare_prophet_cmdstan_env() -> None:
    """Allow Prophet 1.1.5's bundled minimal cmdstan runtime (which includes
    precompiled prophet_model.bin but omits `makefile`) to pass cmdstanpy>=1.3
    path validation on Windows."""
    try:
        import cmdstanpy
        import cmdstanpy.utils.cmdstan as cs_utils
        import prophet

        stan_model_dir = Path(prophet.__file__).resolve().parent / "stan_model"
        bundled_exe = stan_model_dir / "prophet_model.bin"
        if not bundled_exe.exists():
            return

        orig_validate = getattr(cs_utils, "validate_cmdstan_path", None)
        if orig_validate is None or getattr(orig_validate, "_retailq_patched", False):
            return

        def _validate_with_bundled_fallback(path: str) -> None:
            p = Path(path)
            if p.is_dir() and p.parent == stan_model_dir and bundled_exe.exists():
                return
            orig_validate(path)

        _validate_with_bundled_fallback._retailq_patched = True
        cs_utils.validate_cmdstan_path = _validate_with_bundled_fallback
        if hasattr(cmdstanpy, "utils") and hasattr(cmdstanpy.utils, "validate_cmdstan_path"):
            cmdstanpy.utils.validate_cmdstan_path = _validate_with_bundled_fallback
        # Ensure cmdstanpy's set_cmdstan_path module binding also uses it
        import cmdstanpy.model as cs_model
        if hasattr(cs_model, "cmdstan_path"):
            pass
        cmdstan_sub = next(stan_model_dir.glob("cmdstan-*"), None)
        if cmdstan_sub:
            os.environ.setdefault("CMDSTAN", str(cmdstan_sub))
    except Exception as exc:  # noqa: BLE001
        _logger.debug("Prophet CmdStan env preparation skipped: %s", exc)


def prophet_forecast(series: pd.Series, steps: int) -> np.ndarray:
    """Prophet trend + weekly (+ yearly when >= 1 year) seasonality. Raises
    ImportError (not installed) or any CmdStan/fit error - treated by the
    caller as 'model unavailable'."""
    if len(series) < MIN_PROPHET_ROWS:
        raise ForecastError(f"Prophet needs >= {MIN_PROPHET_ROWS} days of history (have {len(series)})")
    _prepare_prophet_cmdstan_env()
    from prophet import Prophet  # lazy: heavy optional dependency

    train = pd.DataFrame({"ds": series.index, "y": series.values})
    model = Prophet(
        daily_seasonality=False,
        weekly_seasonality=True,
        yearly_seasonality=len(series) >= 365,
        interval_width=0.8,
    )
    model.fit(train)
    future = model.make_future_dataframe(periods=steps, freq="D")
    yhat = model.predict(future).tail(steps)["yhat"].to_numpy(dtype=float)
    return np.maximum(yhat, 0.0)


def default_model_fns() -> Dict[str, ModelFn]:
    return {METHOD_PROPHET: prophet_forecast, METHOD_XGBOOST: xgb_forecast}


# ----------------------------------------------------------------------------
# Backtesting + selection
# ----------------------------------------------------------------------------
def choose_backtest_plan(n_days: int, steps_hint: int = 14) -> tuple[int, int]:
    """Returns (holdout_days, folds). Small histories use a single short
    holdout; longer ones use up to 3 rolling origins while keeping enough
    training days in every fold for Prophet/XGBoost when possible."""
    holdout = int(min(max(7, n_days // 8), 28, max(steps_hint, 7)))
    folds = 3 if n_days >= holdout * 3 + 56 else (2 if n_days >= holdout * 2 + MIN_PROPHET_ROWS else 1)
    return holdout, folds


def _run_safely(fn: ModelFn, train: pd.Series, steps: int):
    try:
        out = np.asarray(fn(train, steps), dtype=float)
        if len(out) != steps or not np.all(np.isfinite(out)):
            return None, f"returned an invalid forecast ({len(out)} values)"
        return np.maximum(out, 0.0), None
    except Exception as exc:  # noqa: BLE001 - any model failure is reportable, never fatal
        return None, f"{type(exc).__name__}: {exc}"


def backtest(series: pd.Series, model_fns: Dict[str, ModelFn], holdout: int, folds: int) -> dict:
    """Rolling-origin evaluation. For each fold the models are fitted on the
    data before the fold and asked for the next `holdout` days. Also scores
    the baseline and the mean blend of all working models."""
    per_model_actual: Dict[str, List[float]] = {}
    per_model_pred: Dict[str, List[float]] = {}
    errors: Dict[str, str] = {}
    blend_actual, blend_pred = [], []

    for fold in range(folds):
        end = len(series) - fold * holdout
        train, test = series.iloc[: end - holdout], series.iloc[end - holdout: end]
        if len(train) < MIN_BASELINE_ROWS or len(test) == 0:
            continue
        fold_preds: Dict[str, np.ndarray] = {METHOD_BASELINE: baseline_forecast(train, len(test))}
        for name, fn in model_fns.items():
            if name in errors:
                continue  # already known-broken: don't pay for it again
            pred, err = _run_safely(fn, train, len(test))
            if err:
                errors[name] = err
            else:
                fold_preds[name] = pred
        for name, pred in fold_preds.items():
            per_model_actual.setdefault(name, []).extend(test.values.tolist())
            per_model_pred.setdefault(name, []).extend(pred.tolist())
        working = [p for n, p in fold_preds.items() if n != METHOD_BASELINE]
        if len(working) >= 2:
            blend_actual.extend(test.values.tolist())
            blend_pred.extend(np.mean(working, axis=0).tolist())

    metrics = {name: accuracy_metrics(per_model_actual[name], per_model_pred[name]) for name in per_model_pred}
    if blend_pred:
        metrics[METHOD_BLEND] = accuracy_metrics(blend_actual, blend_pred)
    return {"metrics": metrics, "errors": errors, "holdoutDays": holdout, "folds": folds}


def select_method(metrics: dict, errors: Optional[dict] = None) -> str:
    """Lowest holdout WAPE wins (RMSE as fallback when WAPE is undefined), but
    a model must beat the baseline by MODEL_MUST_BEAT_BASELINE_BY or the
    baseline is kept - an ML model that is no better than 'same weekday
    average' is not worth trusting."""
    def score(m: dict) -> float:
        if not m:
            return float("inf")
        for key in ("wape", "rmse"):
            if m.get(key) is not None:
                return float(m[key])
        return float("inf")

    base = score(metrics.get(METHOD_BASELINE))
    priority = {METHOD_BLEND: 0, METHOD_PROPHET: 1, METHOD_XGBOOST: 2}
    ranked = sorted(
        (name for name in metrics if name != METHOD_BASELINE and score(metrics[name]) < float("inf")),
        key=lambda n: (round(score(metrics[n]), 6), priority.get(n, 9)),  # ties prefer the more robust blend
    )
    if ranked and score(metrics[ranked[0]]) <= base * MODEL_MUST_BEAT_BASELINE_BY:
        return ranked[0]
    return METHOD_BASELINE


def confidence_from_metrics(selected: dict, method: str, stale_days: int, n_days: int) -> float:
    """0-100 display score derived from REAL holdout error (not interval width):
    100 * (1 - WAPE), clamped to [20, 95]; the baseline is capped lower, and
    stale or very short histories are penalised."""
    wape = selected.get("wape") if selected else None
    if wape is None:
        base = 40.0
    else:
        base = 100.0 * (1.0 - min(float(wape), 1.0))
    if method == METHOD_BASELINE:
        base = min(base, 75.0)
    if n_days < 28:
        base = min(base, 50.0)
    if stale_days > 7:
        base -= min(25.0, stale_days / 2.0)
    return round(max(20.0, min(95.0, base)), 2)


# ----------------------------------------------------------------------------
# Public entry point
# ----------------------------------------------------------------------------
def run_forecast(
    series: pd.Series,
    horizon_days: int,
    today: Optional[date] = None,
    model_fns: Optional[Dict[str, ModelFn]] = None,
    winsorize: bool = True,
) -> dict:
    """Backtests every available model + the baseline, picks the best, and
    forecasts `horizon_days` starting from `today` (or the day after the last
    observation if that is later). Never raises for a non-empty history."""
    if series is None or len(series) == 0:
        raise ForecastError("No sales history to forecast from")

    warnings: List[str] = []
    model_fns = default_model_fns() if model_fns is None else model_fns

    clipped = 0
    if winsorize:
        series, clipped = winsorize_series(series)
        if clipped:
            warnings.append(f"{clipped} unusually high day(s) were capped before training so they would not distort the forecast.")

    last_date = series.index.max().date()
    today = today or datetime.utcnow().date()
    stale_days = max((today - last_date).days, 0)
    if stale_days > 7:
        warnings.append(
            f"Sales data ends {stale_days} days ago ({last_date.isoformat()}); the forecast bridges the gap and is less reliable. Import recent sales."
        )
    steps = min(horizon_days + stale_days, MAX_FORECAST_STEPS)

    holdout, folds = choose_backtest_plan(len(series), horizon_days)
    if len(series) - holdout < MIN_BASELINE_ROWS + 3:
        warnings.append("Very little history: accuracy could not be validated with a holdout; the baseline forecast is used.")
        bt = {"metrics": {}, "errors": {}, "holdoutDays": 0, "folds": 0}
    else:
        bt = backtest(series, model_fns, holdout, folds)

    for name, err in bt["errors"].items():
        warnings.append(f"{name} unavailable: {err}")
        _logger.warning("[forecasting_core] %s unavailable during backtest: %s", name, err)

    metrics = bt["metrics"]
    chosen = select_method(metrics, bt["errors"])
    _logger.info("[forecasting_core] selected method=%s (available=%s)", chosen, list(metrics.keys()))

    # ---- final forecasts on the full history ----
    final_preds: Dict[str, np.ndarray] = {}
    final_errors: Dict[str, str] = {}
    for name, fn in model_fns.items():
        # Retry models on full series even if a shorter backtest fold lacked enough rows.
        pred, err = _run_safely(fn, series, steps)
        if err:
            final_errors[name] = err
            warnings.append(f"{name} failed on the final fit: {err}")
        else:
            final_preds[name] = pred
    for name, err in bt["errors"].items():
        if name not in final_errors and name not in final_preds:
            final_errors[name] = err

    # If the chosen model broke on the final fit, step down the chain.
    if chosen == METHOD_BLEND and len(final_preds) >= 2:
        values = np.mean(list(final_preds.values()), axis=0)
    elif chosen in final_preds:
        values = final_preds[chosen]
    elif chosen == METHOD_BLEND and final_preds:
        chosen = next(iter(final_preds))
        values = final_preds[chosen]
    else:
        chosen = METHOD_BASELINE
        values = baseline_forecast(series, steps)

    selected_metrics = metrics.get(chosen) or {}
    rmse = selected_metrics.get("rmse")
    if rmse is None:
        rmse = float(series.iloc[-28:].std(ddof=0)) if len(series) > 1 else float(series.iloc[-1]) * 0.3
    band = 1.2816 * rmse  # ~80% interval

    start_date = last_date + timedelta(days=1)
    all_dates = [start_date + timedelta(days=i) for i in range(steps)]
    keep = [i for i, d in enumerate(all_dates) if d >= today][:horizon_days]
    if not keep:
        # Data ended >= MAX_FORECAST_STEPS ago: anchor future forecast dates from today.
        dates = [today + timedelta(days=i) for i in range(horizon_days)]
        tail_vals = list(values[-horizon_days:])
        while len(tail_vals) < horizon_days:
            tail_vals.extend(values)
        point = np.asarray([float(v) for v in tail_vals[:horizon_days]])
    else:
        dates = [all_dates[i] for i in keep]
        point = np.asarray([float(values[i]) for i in keep])
    lower = np.maximum(
        point - np.array([band * math.sqrt(1.0 + 0.02 * i) for i in range(len(point))]),
        0.0,
    )
    upper = point + np.array([band * math.sqrt(1.0 + 0.02 * i) for i in range(len(point))])

    confidence = confidence_from_metrics(selected_metrics, chosen, stale_days, len(series))
    chain = [METHOD_BLEND, METHOD_PROPHET, METHOD_XGBOOST, METHOD_BASELINE]
    return {
        "dates": dates,
        "values": [round(float(v), 2) for v in point],
        "lower": [round(float(v), 2) for v in lower],
        "upper": [round(float(v), 2) for v in upper],
        "method": chosen,
        "fallbackChain": chain,
        "usedFallback": chosen == METHOD_BASELINE,
        "confidence": confidence,
        "metrics": metrics,
        "selectedMetrics": selected_metrics,
        "modelErrors": final_errors,
        "holdoutDays": bt["holdoutDays"],
        "folds": bt["folds"],
        "trainedThrough": last_date.isoformat(),
        "staleDays": stale_days,
        "trainingDays": int(len(series)),
        "clippedDays": clipped,
        "warnings": warnings,
    }
