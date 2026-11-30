"""
RETAILQ AI Service - Health Check Router
"""
from datetime import datetime, timezone
from fastapi import APIRouter
from app.config import settings
from app.db import read_sql_df

router = APIRouter()


@router.get("/health")
def health_check():
    db_ok = True
    try:
        read_sql_df("SELECT 1 AS ok")
    except Exception:
        db_ok = False
    return {
        "success": db_ok,
        "statusCode": 200 if db_ok else 503,
        "message": f"{settings.SERVICE_NAME} is healthy" if db_ok else f"{settings.SERVICE_NAME} database unreachable",
        "database": "connected" if db_ok else "unreachable",
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
