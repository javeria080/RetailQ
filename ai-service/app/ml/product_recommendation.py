"""
RETAILQ AI Service - Product Recommendation
Item-based collaborative filtering ("customers who bought this also
bought") built from the sale_items co-purchase matrix (baskets =
sales, items = products). scikit-learn's cosine_similarity gives a
product x product similarity matrix; the top-N most similar products
per product are stored as that product's recommendations.
"""
import numpy as np
import pandas as pd
from scipy.sparse import csr_matrix
from sklearn.metrics.pairwise import cosine_similarity

from app.config import settings
from app.db import execute, new_id, now_utc, read_sql_df, transaction
from app.logger import logger
from app.ml import data_quality, registry

MODEL_NAME = "product_recommendation"


def _load_basket_matrix() -> tuple[csr_matrix, list[str]]:
    df = read_sql_df(
        """
        SELECT si.sale_id, si.product_id, SUM(si.quantity) AS qty
        FROM sale_items si
        JOIN sales s ON s.id = si.sale_id
        JOIN products p ON p.id = si.product_id
        WHERE s.status = 'COMPLETED' AND p.is_active = true
        GROUP BY si.sale_id, si.product_id
        """
    )
    if df.empty:
        return csr_matrix((0, 0)), []

    excluded_ids = data_quality.load_excluded_sale_ids()
    if excluded_ids:
        df = df[~df["sale_id"].isin(excluded_ids)].copy()
    if df.empty:
        return csr_matrix((0, 0)), []

    baskets = df["sale_id"].astype("category")
    products = df["product_id"].astype("category")
    matrix = csr_matrix(
        (df["qty"].astype(float), (baskets.cat.codes, products.cat.codes)),
        shape=(len(baskets.cat.categories), len(products.cat.categories)),
    )
    return matrix, list(products.cat.categories)


def train_and_predict(top_n: int | None = None) -> dict:
    top_n = top_n or settings.RECOMMENDATION_TOP_N
    run = registry.start_run(MODEL_NAME, params={"topN": top_n})

    try:
        matrix, product_ids = _load_basket_matrix()
        if matrix.shape[0] < settings.MIN_TRAINING_ROWS or len(product_ids) < 2:
            raise ValueError(
                f"Not enough completed sales with multiple products to build recommendations "
                f"(have {matrix.shape[0]} baskets across {len(product_ids)} products)."
            )

        # Binarize: co-purchase similarity cares whether two products
        # appeared together, not the exact quantities.
        binary_matrix = matrix.copy()
        binary_matrix.data = np.ones_like(binary_matrix.data)

        cooccurrence = (binary_matrix.T @ binary_matrix).toarray()
        similarity = cosine_similarity(binary_matrix.T, dense_output=False).toarray()
        np.fill_diagonal(similarity, 0.0)  # a product is never its own recommendation
        min_support = 2 if (cooccurrence >= 2).sum() > len(product_ids) else 1

        now = now_utc()
        rows = []
        for i, product_id in enumerate(product_ids):
            sims = similarity[i]
            top_idx = np.argsort(sims)[::-1]
            rank = 1
            for j in top_idx:
                if rank > top_n:
                    break
                score = float(sims[j])
                if score <= 0 or cooccurrence[i, j] < min_support:
                    continue
                rows.append({
                    "id": new_id(),
                    "product_id": product_id,
                    "recommended_product_id": product_ids[j],
                    "score": round(score, 4),
                    "rank": rank,
                    "algorithm": "item_based_cf",
                    "model_version": run["version"],
                    "generated_at": now,
                    "created_at": now,
                })
                rank += 1

        _replace_recommendations(rows)

        metrics = {
            "productsCovered": len({r["product_id"] for r in rows}),
            "totalRecommendations": len(rows),
            "baskets": int(matrix.shape[0]),
        }
        registry.complete_run(run["id"], metrics=metrics, training_rows=int(matrix.shape[0]))
        logger.info(f"[product_recommendation] {metrics}")
        return metrics
    except Exception as exc:  # noqa: BLE001
        registry.fail_run(run["id"], str(exc))
        raise


def _replace_recommendations(rows: list[dict]) -> None:
    with transaction() as conn:
        execute("DELETE FROM product_recommendations", conn=conn)
        if rows:
            execute(
                """
                INSERT INTO product_recommendations
                    (id, product_id, recommended_product_id, score, `rank`, algorithm,
                     model_version, generated_at, created_at)
                VALUES
                    (:id, :product_id, :recommended_product_id, :score, :rank, :algorithm,
                     :model_version, :generated_at, :created_at)
                """,
                rows,
                conn=conn,
            )
