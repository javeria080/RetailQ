"""
RETAILQ AI Service - Data Quality Helpers

Two jobs that every analytic model shares:

1. STORE-LOCAL TIME. `sales.sale_date` is stored as a UTC instant. Grouping by
   MySQL's DATE() would bucket by the UTC day, so a sale made at 01:30 local
   time in Pakistan (UTC+5) would land on the *previous* day. Everything here
   converts to the store's timezone (`STORE_TIMEZONE`) in pandas first.

2. ANOMALY EXCLUSION. Sales the anomaly detector has flagged HIGH / CRITICAL
   and that nobody has reviewed yet (a typo'd amount, a bad import ...) must
   not feed forecasts, insights or demand/inventory calculations - otherwise
   one bad row produces a misleading headline. Once a human reviews a flag it
   is treated as accepted and the sale counts again. Every model reports how
   many sales / how much revenue it excluded so nothing is hidden.

The pure functions take plain pandas objects; the two DB loaders import
`app.db` lazily so this module is importable (and testable) without SQLAlchemy.
"""
from __future__ import annotations

from typing import Iterable, Optional
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

import pandas as pd

EXCLUDED_SEVERITIES = ("HIGH", "CRITICAL")


def resolve_timezone(name: Optional[str]):
    """ZoneInfo for `name`, or UTC when it is empty/unknown (never raises)."""
    try:
        return ZoneInfo(name or "UTC")
    except (ZoneInfoNotFoundError, ValueError, KeyError):
        return ZoneInfo("UTC")


def to_store_local(values, tz_name: Optional[str]) -> pd.Series:
    """UTC-naive (or tz-aware) timestamps -> naive store-local wall-clock timestamps."""
    s = pd.to_datetime(pd.Series(values))
    tz = resolve_timezone(tz_name)
    if s.dt.tz is None:
        s = s.dt.tz_localize("UTC")
    return s.dt.tz_convert(tz).dt.tz_localize(None)


def has_time_of_day(local_ts: pd.Series) -> pd.Series:
    """False for date-only values (exactly 00:00:00 or the 12:00:00 noon the
    importer assigns to date-only data) - the hour is meaningless for them and
    must not drive 'odd hour' rules."""
    t = local_ts.dt
    midnight = (t.hour == 0) & (t.minute == 0) & (t.second == 0)
    noon = (t.hour == 12) & (t.minute == 0) & (t.second == 0)
    return ~(midnight | noon)


def filter_excluded(df: pd.DataFrame, id_col: str, excluded_ids: Iterable[str], amount_col: Optional[str] = None):
    """Drops rows whose `id_col` is in `excluded_ids`. Returns (clean_df, info)
    with info = {excludedCount, excludedAmount}."""
    excluded = set(excluded_ids or [])
    if df is None or df.empty or not excluded:
        return df, {"excludedCount": 0, "excludedAmount": 0.0}
    mask = df[id_col].isin(excluded)
    removed = df[mask]
    amount = float(removed[amount_col].astype(float).sum()) if amount_col and not removed.empty else 0.0
    return df[~mask].copy(), {"excludedCount": int(mask.sum()), "excludedAmount": round(amount, 2)}


def load_excluded_sale_ids(read_sql_df=None) -> set:
    """IDs of unreviewed HIGH/CRITICAL anomalous sales (see module docstring)."""
    if read_sql_df is None:
        from app.db import read_sql_df as _read  # lazy: keeps this module importable without SQLAlchemy

        read_sql_df = _read
    df = read_sql_df(
        "SELECT sale_id FROM sales_anomalies WHERE is_reviewed = false AND severity IN :severities",
        {"severities": list(EXCLUDED_SEVERITIES)},
        expanding=("severities",),
    )
    return set(df["sale_id"].tolist()) if not df.empty else set()


def describe_exclusion(info: dict, currency_hint: str = "") -> str:
    """Human text appended to insight descriptions; empty when nothing was excluded."""
    n = int(info.get("excludedCount", 0) or 0)
    if n <= 0:
        return ""
    amt = float(info.get("excludedAmount", 0) or 0)
    plural = "sale was" if n == 1 else "sales were"
    value = f" worth {amt:,.2f}{currency_hint}" if amt else ""
    return f" Note: {n} unusual {plural} excluded{value} pending review (see Sales Anomalies)."
