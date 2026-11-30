"""
RETAILQ CV Service - Health Check Router
"""
from datetime import datetime
from fastapi import APIRouter
from app.config import settings

router = APIRouter()


@router.get("/health")
async def health_check():
    return {
        "success": True,
        "statusCode": 200,
        "message": f"{settings.SERVICE_NAME} is healthy",
        "timestamp": datetime.utcnow().isoformat(),
    }
