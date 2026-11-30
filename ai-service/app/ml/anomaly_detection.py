"""
RETAILQ AI Service - Sales Anomaly Detection

IMPORTANT (framing): this flags STATISTICALLY UNUSUAL sales transactions
for a human to look at - it never claims a confirmed instance of fraud.
An elevated anomaly_score means "this transaction doesn't look like the
store's normal pattern," nothing more. Keep that distinction in any
message text / labels this module produces.

Hybrid approach over each sale's transaction features:
  1. scikit-learn IsolationForest flags statistical outliers (unusual
     combinations of amount, discount, basket size, time-of-day) with
     no labeled training data required.
  2. A small set of retail-specific rules (excessive discount, odd
     hour, refunded/voided status, extreme transaction size) add
     interpretable weight on top of the model score.
The two are blended into a single 0-100 anomaly_score. Only sales that
clear a minimum threshold are written to `sales_anomalies`, so the
table stays a genuine review queue rather than a copy of every sale.
"""
import json

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.preprocessing import StandardScaler

from app.config import settings
from app.db import execute, new_id, now_utc, read_sql_df
from app.logger import logger
from app.ml import data_quality, registry

MODEL_NAME = "anomaly_detection"
ALERT_THRESHOLD = 40.0  # anomaly_score below this is not worth a reviewer's attention
MODEL_WEIGHT = 0.6      # share of the blended score taken from IsolationForest
RULE_WEIGHT = 0.7       # multiplier on the (capped) rule-based score
RULE_SCORE_CAP = 60     # rules alone can contribute at most this much
STALE_DELETE_CHUNK = 500  # ids per DELETE ... IN (...) statement
FEATURE_COLS = ["grand_total", "discount_ratio", "item_count", "total_quantity", "hour", "dow"]


def _load_sale_features() -> pd.DataFrame:
    df = read_sql_df(
        """
        SELECT
            s.id AS sale_id,
            s.status,
            s.subtotal,
            s.discount,
            s.grand_total,
            s.sale_date,
            COUNT(si.id) AS item_count,
            COALESCE(SUM(si.quantity), 0) AS total_quantity
        FROM sales s
        LEFT JOIN sale_items si ON si.sale_id = s.id
        GROUP BY s.id, s.status, s.subtotal, s.discount, s.grand_total, s.sale_date
        """
    )
    if df.empty:
        return df

    for col in ("subtotal", "discount", "grand_total"):
        df[col] = df[col].astype(float)

    df["discount_ratio"] = np.where(df["subtotal"] > 0, df["discount"] / df["subtotal"], 0.0).clip(0, 1)
    # Hour / weekday are judged in the STORE's timezone (sales are stored as UTC instants).
    local = data_quality.to_store_local(df["sale_date"].values, settings.STORE_TIMEZONE)
    df["sale_date"] = local.values
    df["hour"] = local.dt.hour.values
    df["dow"] = local.dt.dayofweek.values
    # Date-only imports have no real time of day (stored as midnight/noon): the
    # "outside normal store hours" rule must not fire for them.
    df["has_time"] = data_quality.has_time_of_day(local).values
    return df


def _rule_flags(row: pd.Series, amount_p99: float) -> list[dict]:
    reasons = []
    if row["discount_ratio"] >= 0.5:
        reasons.append({"reason": f"Discount is {row['discount_ratio'] * 100:.0f}% of subtotal", "weight": 20})
    if row["grand_total"] >= amount_p99:
        reasons.append({"reason": "Transaction amount is in the top 1% of all sales", "weight": 20})
    if row["hour"] in (0, 1, 2, 3, 4) and bool(row.get("has_time", True)):
        reasons.append({"reason": "Transaction occurred outside normal store hours", "weight": 10})
    if row["status"] in ("VOIDED", "REFUNDED"):
        reasons.append({"reason": f"Sale was later {row['status'].lower()}", "weight": 15})
    if row["item_count"] == 1 and row["total_quantity"] >= 20:
        reasons.append({"reason": "Single line item with unusually high quantity", "weight": 10})
    return reasons


def _model_scores(raw: np.ndarray) -> np.ndarray:
    """Scales flipped IsolationForest decision values to a 0-100 "model anomaly
    score" (higher = more unusual). Values <= 0 are the model's own INLIERS and
    score 0; only genuine outliers are scaled, relative to the worst one. (The
    earlier min-max scaling gave the single most unusual sale a 100 in EVERY run,
    even on perfectly clean data.)"""
    raw = np.asarray(raw, dtype=float)
    positive = np.maximum(raw, 0.0)
    return positive / (positive.max() + 1e-9) * 100


def _blend_score(model_score: float, reasons: list[dict]) -> float:
    """Blends the model score with the rule-based reasons into one 0-100
    anomaly_score."""
    rule_score = min(sum(r["weight"] for r in reasons), RULE_SCORE_CAP)
    return min(100.0, model_score * MODEL_WEIGHT + rule_score * RULE_WEIGHT)


def _stale_sale_ids(evaluated_ids: list[str], flagged_ids: list[str]) -> list[str]:
    """Sales evaluated in this run that did NOT clear the threshold - the
    ones whose previous flag (if any) is now stale."""
    flagged = set(flagged_ids)
    return [sale_id for sale_id in evaluated_ids if sale_id not in flagged]


def _severity(score: float) -> str:
    if score >= 85:
        return "CRITICAL"
    if score >= 65:
        return "HIGH"
    if score >= 40:
        return "MEDIUM"
    return "LOW"


def train_and_predict() -> dict:
    run = registry.start_run(MODEL_NAME, params={"contamination": settings.ANOMALY_CONTAMINATION})

    try:
        df = _load_sale_features()
        if len(df) < settings.MIN_TRAINING_ROWS:
            raise ValueError(f"Not enough sales to run anomaly detection (have {len(df)}, need >= {settings.MIN_TRAINING_ROWS}).")

        X = StandardScaler().fit_transform(df[FEATURE_COLS])
        model = IsolationForest(
            n_estimators=200, contamination=settings.ANOMALY_CONTAMINATION, random_state=42,
        )
        model.fit(X)

        # decision_function: higher = more normal. Flip + min-max scale to 0-100 "model anomaly score".
        raw = -model.decision_function(X)
        model_score = _model_scores(raw)

        amount_p99 = float(df["grand_total"].quantile(0.99))
        now = now_utc()
        rows = []
        for idx, (_, row) in enumerate(df.iterrows()):
            reasons = _rule_flags(row, amount_p99)
            blended = _blend_score(model_score[idx], reasons)

            if blended < ALERT_THRESHOLD:
                continue
            if not reasons:
                reasons = [{"reason": "Statistically unusual compared to the store's normal sales pattern", "weight": 0}]

            rows.append({
                "id": new_id(),
                "sale_id": row["sale_id"],
                "anomaly_score": round(float(blended), 2),
                "severity": _severity(blended),
                "reasons": json.dumps(reasons),
                "model_version": run["version"],
                "detected_at": now,
                "created_at": now,
                "updated_at": now,
            })

        _upsert_anomalies(rows)
        # Upsert first, then clear: if clearing fails the old flags simply
        # remain until the next run, rather than the queue ending up empty.
        cleared = _clear_stale_anomalies(
            _stale_sale_ids(df["sale_id"].tolist(), [r["sale_id"] for r in rows])
        )

        severity_counts = pd.Series([r["severity"] for r in rows]).value_counts().to_dict() if rows else {}
        metrics = {
            "salesEvaluated": len(df),
            "anomaliesFlagged": len(rows),
            "staleFlagsCleared": cleared,
            "severityCounts": severity_counts,
        }
        registry.complete_run(run["id"], metrics=metrics, training_rows=len(df))
        logger.info(f"[anomaly_detection] {metrics}")
        return metrics
    except Exception as exc:  # noqa: BLE001
        registry.fail_run(run["id"], str(exc))
        raise


def _upsert_anomalies(rows: list[dict]) -> None:
    if not rows:
        return
    execute(
        """
        INSERT INTO sales_anomalies
            (id, sale_id, anomaly_score, severity, reasons, is_reviewed,
             model_version, detected_at, created_at, updated_at)
        VALUES
            (:id, :sale_id, :anomaly_score, :severity, :reasons, false,
             :model_version, :detected_at, :created_at, :updated_at)
        ON DUPLICATE KEY UPDATE
            anomaly_score = IF(is_reviewed, anomaly_score, VALUES(anomaly_score)),
            severity = IF(is_reviewed, severity, VALUES(severity)),
            reasons = IF(is_reviewed, reasons, VALUES(reasons)),
            model_version = IF(is_reviewed, model_version, VALUES(model_version)),
            detected_at = IF(is_reviewed, detected_at, VALUES(detected_at)),
            updated_at = IF(is_reviewed, updated_at, VALUES(updated_at))
        """,
        rows,
    )


def _clear_stale_anomalies(sale_ids: list[str]) -> int:
    """Deletes the unreviewed anomaly rows of sales that were re-evaluated
    this run and no longer clear ALERT_THRESHOLD. Reviewed rows are never
    deleted (they record an analyst's decision)."""
    deleted_count = 0
    for start in range(0, len(sale_ids), STALE_DELETE_CHUNK):
        chunk = sale_ids[start:start + STALE_DELETE_CHUNK]
        deleted = execute(
            "DELETE FROM sales_anomalies WHERE is_reviewed = false AND sale_id IN :sale_ids",
            {"sale_ids": chunk},
            expanding=("sale_ids",),
        )
        if isinstance(deleted, int):
            deleted_count += deleted
    return deleted_count
