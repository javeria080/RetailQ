"""
RETAILQ AI Service - Model Registry Routes
Read-only visibility into `ml_models` for ops/debugging.
"""
import pandas as pd
from fastapi import APIRouter, Depends

from app.core.security import require_internal_api_key
from app.db import read_sql_df

router = APIRouter(dependencies=[Depends(require_internal_api_key)])


@router.get("")
def list_models():
    df = read_sql_df(
        """
        SELECT name, version, status, metrics, training_rows, trained_at, updated_at
        FROM ml_models
        ORDER BY updated_at DESC
        LIMIT 50
        """
    )
    if df.empty:
        return {"success": True, "statusCode": 200, "message": "Model registry", "data": []}

    records = df.astype(object).where(pd.notnull(df), None).to_dict(orient="records")
    for row in records:
        for col in ("trained_at", "updated_at"):
            if row.get(col) is not None:
                row[col] = str(row[col])
    return {"success": True, "statusCode": 200, "message": "Model registry", "data": records}
