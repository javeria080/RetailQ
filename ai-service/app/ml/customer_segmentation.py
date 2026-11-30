"""
RETAILQ AI Service - Customer Segmentation
Classic RFM (Recency / Frequency / Monetary) analysis over each
customer's completed sales, quintile-scored (1-5), clustered with
scikit-learn KMeans for an unsupervised grouping (`clusterId`), and
mapped to a named business segment (Champions, At Risk, Lost, ...)
using standard RFM segment rules. Results are upserted into
`customer_segments` (one current row per customer).
"""
from datetime import timedelta

import numpy as np
import pandas as pd
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

from app.config import settings
from app.db import execute, new_id, now_utc, read_sql_df
from app.logger import logger
from app.ml import data_quality, registry

MODEL_NAME = "customer_segmentation"
N_CLUSTERS = 5


def _load_rfm() -> pd.DataFrame:
    since = now_utc() - timedelta(days=settings.RFM_LOOKBACK_DAYS)
    query = """
        SELECT id AS sale_id, customer_id, sale_date, grand_total
        FROM sales
        WHERE status = 'COMPLETED' AND customer_id IS NOT NULL AND sale_date >= :since
    """
    raw = read_sql_df(query, {"since": since})
    if raw.empty:
        return pd.DataFrame(columns=["customer_id", "recency", "frequency", "monetary"])

    raw["grand_total"] = raw["grand_total"].astype(float)
    clean, _ = data_quality.filter_excluded(raw, "sale_id", data_quality.load_excluded_sale_ids(), amount_col="grand_total")
    if clean.empty:
        return pd.DataFrame(columns=["customer_id", "recency", "frequency", "monetary"])

    clean = clean.copy()
    clean["local_date"] = data_quality.to_store_local(clean["sale_date"].values, settings.STORE_TIMEZONE).dt.normalize()
    today_local = data_quality.to_store_local([now_utc()], settings.STORE_TIMEZONE).iloc[0].normalize()

    grouped = clean.groupby("customer_id", as_index=False).agg(
        last_sale=("local_date", "max"),
        frequency=("sale_id", "count"),
        monetary=("grand_total", "sum"),
    )
    grouped["recency"] = (today_local - grouped["last_sale"]).dt.days.clip(lower=0).astype(int)
    grouped["frequency"] = grouped["frequency"].astype(int)
    grouped["monetary"] = grouped["monetary"].astype(float)
    return grouped[["customer_id", "recency", "frequency", "monetary"]]


def _quintile_score(series: pd.Series, higher_is_better: bool) -> pd.Series:
    try:
        ranks = pd.qcut(series.rank(method="first"), 5, labels=[1, 2, 3, 4, 5])
    except ValueError:
        # Fewer distinct values than bins (small dataset) - fall back to
        # a coarse rank-based split instead of failing training.
        ranks = pd.cut(series.rank(method="first"), 5, labels=[1, 2, 3, 4, 5])
    scores = ranks.astype(int)
    return scores if higher_is_better else (6 - scores)


def _label_segment(r: int, f: int) -> str:
    if r >= 4 and f >= 4:
        return "CHAMPIONS"
    if r >= 3 and f >= 3:
        return "LOYAL_CUSTOMERS"
    if r >= 4 and f <= 2:
        return "NEW_CUSTOMERS"
    if r == 3 and f <= 2:
        return "POTENTIAL_LOYALIST"
    if r <= 2 and f >= 4:
        return "CANT_LOSE"
    if r <= 2 and f == 3:
        return "AT_RISK"
    if r == 1 and f <= 2:
        return "LOST"
    return "HIBERNATING"


def train_and_predict() -> dict:
    run = registry.start_run(MODEL_NAME, params={"lookbackDays": settings.RFM_LOOKBACK_DAYS, "clusters": N_CLUSTERS})

    try:
        rfm = _load_rfm()
        min_customers = N_CLUSTERS
        if len(rfm) < min_customers:
            raise ValueError(
                f"Not enough customers with purchase history to segment (have {len(rfm)}, "
                f"need >= {min_customers})."
            )

        rfm["recency_score"] = _quintile_score(rfm["recency"], higher_is_better=False)
        rfm["frequency_score"] = _quintile_score(rfm["frequency"], higher_is_better=True)
        rfm["monetary_score"] = _quintile_score(rfm["monetary"], higher_is_better=True)
        rfm["segment"] = rfm.apply(lambda row: _label_segment(row["recency_score"], row["frequency_score"]), axis=1)

        rfm_scaled_input = np.log1p(np.maximum(rfm[["recency", "frequency", "monetary"]].to_numpy(dtype=float), 0.0))
        features = StandardScaler().fit_transform(rfm_scaled_input)
        k = min(N_CLUSTERS, len(rfm) - 1) if len(rfm) > N_CLUSTERS else max(2, len(rfm) - 1)
        kmeans = KMeans(n_clusters=k, n_init=10, random_state=42)
        rfm["cluster_id"] = kmeans.fit_predict(features)

        try:
            score = silhouette_score(features, rfm["cluster_id"]) if k > 1 else 0.0
        except ValueError:
            score = 0.0

        now = now_utc()
        rows = [
            {
                "id": new_id(),
                "customer_id": row["customer_id"],
                "segment": row["segment"],
                "recency": int(row["recency"]),
                "frequency": int(row["frequency"]),
                "monetary": round(float(row["monetary"]), 2),
                "recency_score": int(row["recency_score"]),
                "frequency_score": int(row["frequency_score"]),
                "monetary_score": int(row["monetary_score"]),
                "cluster_id": int(row["cluster_id"]),
                "model_version": run["version"],
                "generated_at": now,
                "created_at": now,
                "updated_at": now,
            }
            for _, row in rfm.iterrows()
        ]
        _upsert_segments(rows)

        segment_counts = rfm["segment"].value_counts().to_dict()
        metrics = {"customersSegmented": len(rows), "silhouetteScore": round(float(score), 3), "segmentCounts": segment_counts}
        registry.complete_run(run["id"], metrics=metrics, training_rows=len(rfm))
        logger.info(f"[customer_segmentation] {metrics}")
        return metrics
    except Exception as exc:  # noqa: BLE001
        registry.fail_run(run["id"], str(exc))
        raise


def _upsert_segments(rows: list[dict]) -> None:
    if not rows:
        return
    execute(
        """
        INSERT INTO customer_segments
            (id, customer_id, segment, recency, frequency, monetary,
             recency_score, frequency_score, monetary_score, cluster_id,
             model_version, generated_at, created_at, updated_at)
        VALUES
            (:id, :customer_id, :segment, :recency, :frequency, :monetary,
             :recency_score, :frequency_score, :monetary_score, :cluster_id,
             :model_version, :generated_at, :created_at, :updated_at)
        ON DUPLICATE KEY UPDATE
            segment = VALUES(segment),
            recency = VALUES(recency),
            frequency = VALUES(frequency),
            monetary = VALUES(monetary),
            recency_score = VALUES(recency_score),
            frequency_score = VALUES(frequency_score),
            monetary_score = VALUES(monetary_score),
            cluster_id = VALUES(cluster_id),
            model_version = VALUES(model_version),
            generated_at = VALUES(generated_at),
            updated_at = VALUES(updated_at)
        """,
        rows,
    )
