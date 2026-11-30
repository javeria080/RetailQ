"""
RETAILQ AI Service - Model Registry
Every training run gets a row in `ml_models` (status TRAINING ->
READY/FAILED) so the Node backend / dashboard can show what's trained,
when, and how well it performed (metrics JSON), without needing to
talk to the Python process directly. Model artifacts themselves are
persisted to disk with joblib so predict-only calls don't retrain.
"""
import json
import os
from pathlib import Path
from typing import Any

import joblib

from app.config import settings
from app.db import execute, new_id, now_utc, read_sql_df
from app.logger import logger


def _json_safe(value):
    """json.dumps() rejects NaN/Infinity (MySQL's JSON type does too) and numpy scalars."""
    import math

    if isinstance(value, dict):
        return {str(k): _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(v) for v in value]
    if hasattr(value, "item") and not isinstance(value, (str, bytes)):
        try:
            value = value.item()
        except Exception:  # noqa: BLE001
            return str(value)
    if isinstance(value, float) and (math.isnan(value) or math.isinf(value)):
        return None
    if isinstance(value, (str, int, float, bool)) or value is None:
        return value
    return str(value)


def _version() -> str:
    return now_utc().strftime("%Y%m%d%H%M%S")


def start_run(name: str, params: dict[str, Any] | None = None) -> dict[str, str]:
    """Insert a TRAINING row. Returns {id, version} for the caller to
    finish with `complete_run` or `fail_run`."""
    model_id = new_id()
    version = _version()
    execute(
        """
        INSERT INTO ml_models (id, name, version, status, params_json, created_at, updated_at)
        VALUES (:id, :name, :version, 'TRAINING', :params_json, :now, :now)
        """,
        {
            "id": model_id,
            "name": name,
            "version": version,
            "params_json": json.dumps(_json_safe(params or {})),
            "now": now_utc(),
        },
    )
    logger.info(f"[registry] started training run {name}@{version} ({model_id})")
    return {"id": model_id, "version": version}


def complete_run(model_id: str, *, metrics: dict[str, Any] | None = None, training_rows: int | None = None) -> None:
    execute(
        """
        UPDATE ml_models
        SET status = 'READY', metrics = :metrics, training_rows = :training_rows,
            trained_at = :now, updated_at = :now, error_message = NULL
        WHERE id = :id
        """,
        {
            "id": model_id,
            "metrics": json.dumps(_json_safe(metrics or {})),
            "training_rows": training_rows,
            "now": now_utc(),
        },
    )
    logger.info(f"[registry] run {model_id} READY metrics={metrics}")


def fail_run(model_id: str, error_message: str) -> None:
    execute(
        """
        UPDATE ml_models
        SET status = 'FAILED', error_message = :error_message, updated_at = :now
        WHERE id = :id
        """,
        {"id": model_id, "error_message": error_message[:2000], "now": now_utc()},
    )
    logger.error(f"[registry] run {model_id} FAILED: {error_message}")


def latest_ready(name: str) -> dict[str, Any] | None:
    df = read_sql_df(
        """
        SELECT id, name, version, status, metrics, training_rows, trained_at
        FROM ml_models
        WHERE name = :name AND status = 'READY'
        ORDER BY trained_at DESC
        LIMIT 1
        """,
        {"name": name},
    )
    if df.empty:
        return None
    return df.iloc[0].to_dict()


def model_artifact_path(name: str, version: str) -> Path:
    directory = Path(settings.MODEL_STORAGE_DIR)
    directory.mkdir(parents=True, exist_ok=True)
    return directory / f"{name}__{version}.joblib"


def save_artifact(name: str, version: str, obj: Any) -> str:
    path = model_artifact_path(name, version)
    joblib.dump(obj, path)
    return str(path)


def load_latest_artifact(name: str) -> Any | None:
    latest = latest_ready(name)
    if not latest:
        return None
    path = model_artifact_path(name, latest["version"])
    if not os.path.exists(path):
        return None
    return joblib.load(path)
