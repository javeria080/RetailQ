"""
RETAILQ CV Service - Internal Service Authentication
Every /video endpoint (except /health and /) requires the same shared
secret the Node backend has configured as CV_SERVICE_API_KEY (see
backend/.env.example) - service-to-service auth, not end-user auth.
End users hit the Node backend; only the Node backend calls here (see
backend/src/modules/videos/cv.client.js).
"""
from fastapi import Header

from app.core.exceptions import ServiceError


async def require_internal_api_key(x_internal_api_key: str | None = Header(default=None)) -> None:
    import hmac
    from app.config import settings  # local import avoids import-order issues in tests

    if not settings.INTERNAL_API_KEY:
        raise ServiceError("CV service is missing INTERNAL_API_KEY configuration", status_code=500)

    if not x_internal_api_key or not hmac.compare_digest(x_internal_api_key, settings.INTERNAL_API_KEY):
        raise ServiceError("Invalid or missing internal API key", status_code=401)
