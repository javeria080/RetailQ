"""
RETAILQ AI Assistant - Data Tools
Deterministic SQL lookups grounded in MySQL (`STORE_TIMEZONE`-aware).
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pandas as pd

from app.config import settings
from app.db import read_sql_df
from app.ml import data_quality


def _df_to_records(df: pd.DataFrame) -> list[dict]:
    if df.empty:
        return []
    return df.astype(object).where(pd.notnull(df), None).to_dict(orient="records")


def _store_utc_day_bounds(days_back: int = 0) -> tuple[datetime, datetime]:
    """Returns (start_utc_naive, end_utc_naive) covering `days_back` + today in STORE_TIMEZONE."""
    tz = data_quality.resolve_timezone(settings.STORE_TIMEZONE)
    now_local = datetime.now(timezone.utc).astimezone(tz)
    start_local = (now_local - timedelta(days=days_back)).replace(hour=0, minute=0, second=0, microsecond=0)
    end_local = now_local.replace(hour=23, minute=59, second=59, microsecond=999000)
    return (
        start_local.astimezone(timezone.utc).replace(tzinfo=None),
        end_local.astimezone(timezone.utc).replace(tzinfo=None),
    )


def get_today_sales(**_kwargs) -> dict:
    start_utc, end_utc = _store_utc_day_bounds(0)
    df = read_sql_df(
        """
        SELECT COUNT(*) AS sales_count,
               COALESCE(SUM(grand_total), 0) AS total_revenue,
               COALESCE(AVG(grand_total), 0) AS avg_order_value
        FROM sales
        WHERE status = 'COMPLETED' AND sale_date >= :start_utc AND sale_date <= :end_utc
        """,
        {"start_utc": start_utc, "end_utc": end_utc},
    )
    row = df.iloc[0]
    return {
        "sales_count": int(row["sales_count"]),
        "total_revenue": float(row["total_revenue"]),
        "avg_order_value": float(row["avg_order_value"]),
        "summary": (
            f"Today, RETAILQ recorded {int(row['sales_count'])} completed sale(s) "
            f"totaling Rs. {float(row['total_revenue']):,.2f} "
            f"(average order value Rs. {float(row['avg_order_value']):,.2f})."
        ),
    }


def get_weekly_revenue(**_kwargs) -> dict:
    start_utc, end_utc = _store_utc_day_bounds(6)
    df = read_sql_df(
        """
        SELECT sale_date, grand_total
        FROM sales
        WHERE status = 'COMPLETED' AND sale_date >= :start_utc AND sale_date <= :end_utc
        ORDER BY sale_date ASC
        """,
        {"start_utc": start_utc, "end_utc": end_utc},
    )
    if df.empty:
        return {
            "days": [],
            "total_revenue": 0.0,
            "total_sales": 0,
            "summary": "Over the last 7 days, RETAILQ recorded 0 completed sales (Rs. 0.00).",
        }

    df = df.copy()
    df["day"] = data_quality.to_store_local(df["sale_date"].values, settings.STORE_TIMEZONE).dt.date.astype(str)
    df["grand_total"] = df["grand_total"].astype(float)
    grouped = df.groupby("day", as_index=False).agg(revenue=("grand_total", "sum"), sales_count=("grand_total", "count"))
    records = grouped.sort_values("day").to_dict(orient="records")
    for r in records:
        r["revenue"] = round(float(r["revenue"]), 2)
        r["sales_count"] = int(r["sales_count"])
    total_revenue = round(sum(r["revenue"] for r in records), 2)
    total_sales = sum(r["sales_count"] for r in records)
    return {
        "days": records,
        "total_revenue": total_revenue,
        "total_sales": total_sales,
        "summary": (
            f"Over the last 7 days, RETAILQ generated Rs. {total_revenue:,.2f} in revenue "
            f"across {total_sales} completed sale(s)."
        ),
    }


def get_low_stock_products(limit: int = 10, **_kwargs) -> dict:
    cnt_df = read_sql_df(
        """
        SELECT COUNT(*) AS total_low
        FROM inventory i
        JOIN products p ON p.id = i.product_id
        WHERE p.is_active = true AND i.quantity <= i.reorder_level
        """
    )
    total_low = int(cnt_df.iloc[0]["total_low"] or 0)
    df = read_sql_df(
        """
        SELECT p.name AS product_name, p.sku, i.quantity, i.reorder_level
        FROM inventory i
        JOIN products p ON p.id = i.product_id
        WHERE p.is_active = true AND i.quantity <= i.reorder_level
        ORDER BY (i.quantity - i.reorder_level) ASC
        LIMIT :limit
        """,
        {"limit": int(limit)},
    )
    records = _df_to_records(df)
    if not records:
        summary = "No active products are currently at or below their reorder level. Inventory looks healthy."
    else:
        names = ", ".join(f"{r['product_name']} ({r['quantity']} left)" for r in records[:5])
        summary = f"{total_low} active product(s) are at or below their reorder level, including: {names}."
    return {"products": records, "count": total_low, "summary": summary}


def get_top_customers(limit: int = 5, **_kwargs) -> dict:
    df = read_sql_df(
        """
        SELECT c.full_name AS customer_name, c.email,
               COUNT(s.id) AS orders,
               COALESCE(SUM(s.grand_total), 0) AS total_spent
        FROM sales s
        JOIN customers c ON c.id = s.customer_id
        WHERE s.status = 'COMPLETED'
        GROUP BY c.id, c.full_name, c.email
        ORDER BY total_spent DESC
        LIMIT :limit
        """,
        {"limit": int(limit)},
    )
    records = _df_to_records(df)
    for r in records:
        r["total_spent"] = float(r["total_spent"])
    if not records:
        summary = "No completed sales are linked to a customer yet, so there's no top-customer ranking to show."
    else:
        names = ", ".join(f"{r['customer_name']} (Rs. {r['total_spent']:,.0f})" for r in records)
        summary = f"Top customers by spend: {names}."
    return {"customers": records, "summary": summary}


def get_best_selling_products(limit: int = 5, days: int = 30, **_kwargs) -> dict:
    start_utc, end_utc = _store_utc_day_bounds(max(int(days) - 1, 0))
    df = read_sql_df(
        """
        SELECT p.name AS product_name, p.sku,
               SUM(si.quantity) AS units_sold,
               SUM(si.subtotal) AS revenue
        FROM sale_items si
        JOIN sales s ON s.id = si.sale_id
        JOIN products p ON p.id = si.product_id
        WHERE s.status = 'COMPLETED' AND p.is_active = true
          AND s.sale_date >= :start_utc AND s.sale_date <= :end_utc
        GROUP BY p.id, p.name, p.sku
        ORDER BY units_sold DESC
        LIMIT :limit
        """,
        {"limit": int(limit), "start_utc": start_utc, "end_utc": end_utc},
    )
    records = _df_to_records(df)
    for r in records:
        r["units_sold"] = int(r["units_sold"])
        r["revenue"] = float(r["revenue"])
    if not records:
        summary = f"No products sold in the last {days} days."
    else:
        names = ", ".join(f"{r['product_name']} ({r['units_sold']} units)" for r in records)
        summary = f"Best-selling products in the last {days} days: {names}."
    return {"products": records, "windowDays": days, "summary": summary}


def get_inventory_status(**_kwargs) -> dict:
    counts_df = read_sql_df(
        """
        SELECT COUNT(*) AS tracked_products,
               SUM(CASE WHEN i.quantity <= i.reorder_level THEN 1 ELSE 0 END) AS low_stock_count,
               SUM(CASE WHEN i.quantity = 0 THEN 1 ELSE 0 END) AS out_of_stock_count,
               COALESCE(SUM(i.quantity * p.cost_price), 0) AS inventory_value
        FROM inventory i
        JOIN products p ON p.id = i.product_id
        WHERE p.is_active = true
        """
    )
    counts = counts_df.iloc[0]
    tracked = int(counts["tracked_products"] or 0)
    low = int(counts["low_stock_count"] or 0)
    out = int(counts["out_of_stock_count"] or 0)
    value = float(counts["inventory_value"] or 0)
    return {
        "tracked_products": tracked,
        "low_stock_count": low,
        "out_of_stock_count": out,
        "inventory_value": value,
        "summary": (
            f"RETAILQ is tracking inventory for {tracked} active product(s): {low} are low on stock and "
            f"{out} are out of stock. Total inventory value (at cost) is Rs. {value:,.2f}."
        ),
    }


def get_forecast(product_name: str | None = None, limit: int = 30, **_kwargs) -> dict:
    if product_name:
        df = read_sql_df(
            """
            SELECT f.type, f.period_start, f.period_end, f.predicted_value,
                   f.confidence_score, p.name AS product_name
            FROM forecasts f
            JOIN products p ON p.id = f.product_id
            WHERE p.name LIKE :like_pattern
            ORDER BY f.generated_at DESC, f.period_start ASC
            LIMIT :limit
            """,
            {"like_pattern": f"%{product_name}%", "limit": int(limit)},
        )
    else:
        # Aggregate store-wide SALES_FORECAST horizon instead of leaking an arbitrary INVENTORY_FORECAST row.
        df = read_sql_df(
            """
            SELECT f.type, f.period_start, f.period_end, f.predicted_value,
                   f.confidence_score, NULL AS product_name
            FROM forecasts f
            WHERE f.type = 'SALES_FORECAST'
            ORDER BY f.period_start ASC
            LIMIT :limit
            """,
            {"limit": int(limit)},
        )

    records = _df_to_records(df)
    for r in records:
        r["period_start"] = str(r["period_start"])[:10]
        r["period_end"] = str(r["period_end"])[:10]
        r["predicted_value"] = float(r["predicted_value"])
        r["confidence_score"] = float(r["confidence_score"])

    if not records:
        summary = (
            f"No forecasts have been generated yet for \"{product_name}\"."
            if product_name
            else "No sales forecast has been generated yet. Run AI Insights training first."
        )
        return {"forecasts": [], "summary": summary}

    if product_name:
        top = records[0]
        summary = (
            f"Latest {top['type'].replace('_', ' ').title()} for {top['product_name']}: "
            f"{top['predicted_value']:,.2f} for {top['period_start']} to {top['period_end']} "
            f"(confidence {top['confidence_score']:.0f}%)."
        )
        return {"forecasts": records, "summary": summary}

    total_rev = sum(r["predicted_value"] for r in records)
    avg_daily = total_rev / len(records)
    avg_conf = sum(r["confidence_score"] for r in records) / len(records)
    peak = max(records, key=lambda r: r["predicted_value"])
    summary = (
        f"Sales Forecast ({len(records)} days, {records[0]['period_start']} to {records[-1]['period_start']}): "
        f"Total projected revenue Rs. {total_rev:,.2f} (daily avg Rs. {avg_daily:,.2f}, "
        f"peak {peak['period_start']} at Rs. {peak['predicted_value']:,.2f}, avg confidence {avg_conf:.0f}%)."
    )
    return {
        "forecasts": records,
        "total_predicted_revenue": round(total_rev, 2),
        "avg_daily_revenue": round(avg_daily, 2),
        "avg_confidence": round(avg_conf, 1),
        "summary": summary,
    }


def get_business_insights(limit: int = 5, **_kwargs) -> dict:
    df = read_sql_df(
        """
        SELECT title, type, description, metric_value, period_start, period_end, generated_at
        FROM business_insights
        ORDER BY generated_at DESC
        LIMIT :limit
        """,
        {"limit": int(limit)},
    )
    records = _df_to_records(df)
    for r in records:
        r["generated_at"] = str(r["generated_at"])
        r["period_start"] = str(r["period_start"])[:10]
        r["period_end"] = str(r["period_end"])[:10]
        if r.get("metric_value") is not None:
            r["metric_value"] = float(r["metric_value"])
    if not records:
        summary = "No business insights have been generated yet. Run AI Insights generation first."
    else:
        titles = "; ".join(r["title"] for r in records)
        summary = f"Latest business insights: {titles}."
    return {"insights": records, "summary": summary}


def get_sales_anomalies(limit: int = 5, **_kwargs) -> dict:
    df = read_sql_df(
        """
        SELECT sa.anomaly_score, sa.severity, sa.is_reviewed, sa.detected_at,
               s.invoice_number, s.grand_total
        FROM sales_anomalies sa
        JOIN sales s ON s.id = sa.sale_id
        ORDER BY sa.is_reviewed ASC, sa.anomaly_score DESC
        LIMIT :limit
        """,
        {"limit": int(limit)},
    )
    records = _df_to_records(df)
    for r in records:
        r["anomaly_score"] = float(r["anomaly_score"])
        r["grand_total"] = float(r["grand_total"])
        r["detected_at"] = str(r["detected_at"])[:10]
    if not records:
        summary = "No unusual sales anomalies are currently flagged for review."
    else:
        unreviewed = sum(1 for r in records if not r["is_reviewed"])
        top = records[0]
        summary = (
            f"Found {len(records)} flagged sales anomaly(ies) ({unreviewed} pending review). "
            f"Highest score: {top['invoice_number']} (Rs. {top['grand_total']:,.2f}, "
            f"{top['severity']}, score {top['anomaly_score']:.0f}/100)."
        )
    return {"anomalies": records, "summary": summary}


def get_customer_segments(**_kwargs) -> dict:
    df = read_sql_df(
        """
        SELECT segment, COUNT(*) AS customer_count, ROUND(SUM(monetary), 2) AS total_revenue
        FROM customer_segments
        GROUP BY segment
        ORDER BY total_revenue DESC
        """
    )
    records = _df_to_records(df)
    for r in records:
        r["customer_count"] = int(r["customer_count"])
        r["total_revenue"] = float(r["total_revenue"] or 0)
    if not records:
        summary = "No customer segments have been generated yet. Run AI Insights training first."
    else:
        parts = ", ".join(f"{r['segment'].replace('_', ' ').title()}: {r['customer_count']}" for r in records)
        summary = f"Customer RFM segmentation across {sum(r['customer_count'] for r in records)} customer(s): {parts}."
    return {"segments": records, "summary": summary}


def get_product_recommendations(limit: int = 5, **_kwargs) -> dict:
    df = read_sql_df(
        """
        SELECT p1.name AS product_name, p2.name AS recommended_name, pr.score
        FROM product_recommendations pr
        JOIN products p1 ON p1.id = pr.product_id
        JOIN products p2 ON p2.id = pr.recommended_product_id
        ORDER BY pr.score DESC, pr.rank ASC
        LIMIT :limit
        """,
        {"limit": int(limit)},
    )
    records = _df_to_records(df)
    for r in records:
        r["score"] = float(r["score"])
    if not records:
        summary = "No product recommendations have been trained yet."
    else:
        pairs = ", ".join(f"{r['product_name']} -> {r['recommended_name']} ({r['score']:.2f})" for r in records[:3])
        summary = f"Top product co-purchase recommendations: {pairs}."
    return {"recommendations": records, "summary": summary}


def get_model_status(**_kwargs) -> dict:
    df = read_sql_df(
        """
        SELECT name, version, status, metrics, training_rows, trained_at
        FROM ml_models
        ORDER BY updated_at DESC
        LIMIT 12
        """
    )
    records = _df_to_records(df)
    latest_by_name = {}
    for r in records:
        if r["name"] not in latest_by_name:
            r["trained_at"] = str(r["trained_at"]) if r.get("trained_at") else None
            latest_by_name[r["name"]] = r
    summary_rows = list(latest_by_name.values())
    if not summary_rows:
        summary = "No ML training runs recorded yet."
    else:
        items = ", ".join(f"{m['name']} ({m['status']})" for m in summary_rows)
        summary = f"Latest AI model runs: {items}."
    return {"models": summary_rows, "summary": summary}


TOOL_REGISTRY = {
    "today_sales": get_today_sales,
    "weekly_revenue": get_weekly_revenue,
    "low_stock": get_low_stock_products,
    "top_customers": get_top_customers,
    "best_selling": get_best_selling_products,
    "inventory_status": get_inventory_status,
    "forecast": get_forecast,
    "business_insights": get_business_insights,
    "sales_anomalies": get_sales_anomalies,
    "customer_segments": get_customer_segments,
    "product_recommendations": get_product_recommendations,
    "model_status": get_model_status,
}

TOOL_DESCRIPTIONS = {
    "today_sales": "Today's total sales revenue, number of sales, and average order value.",
    "weekly_revenue": "Revenue and sales count for each of the last 7 days.",
    "low_stock": "Active products at or below their reorder level.",
    "top_customers": "Customers ranked by total amount spent.",
    "best_selling": "Products ranked by units sold in a recent time window.",
    "inventory_status": "Overall inventory health: tracked active products, low/out-of-stock counts, total value.",
    "forecast": "AI-generated aggregate sales forecast or per-product demand forecast.",
    "business_insights": "Latest AI-generated business insights and trends.",
    "sales_anomalies": "Flagged unusual transactions in the anomaly review queue.",
    "customer_segments": "Customer RFM segmentation distribution and revenue.",
    "product_recommendations": "Top co-purchased product bundle recommendations.",
    "model_status": "Latest ML model training runs, status, and evaluation metrics.",
}
