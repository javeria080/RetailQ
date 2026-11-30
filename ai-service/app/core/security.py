"""
RETAILQ AI Service - Internal Service Authentication
Every AI endpoint (except /health and /) requires the same shared
secret the Node backend already has configured as AI_SERVICE_API_KEY
(see backend/.env.example). This is service-to-service auth, not
end-user auth — end users hit the Node backend, which forwards
authorized requests here (see backend/src/modules/ai-insights/ai.client.js).
"""
import hmac

from fastapi import Header

from app.core.exceptions import ServiceError


async def require_internal_api_key(x_internal_api_key: str | None = Header(default=None)) -> None:
    from app.config import settings  # local import avoids import-order issues in tests

    if not settings.INTERNAL_API_KEY:
        # Explicit misconfiguration should fail loudly rather than silently
        # allow every request through in production.
        raise ServiceError("AI service is missing INTERNAL_API_KEY configuration", status_code=500)

    if not x_internal_api_key or not hmac.compare_digest(
        x_internal_api_key.encode("utf-8"), settings.INTERNAL_API_KEY.encode("utf-8")
    ):
        raise ServiceError("Invalid or missing internal API key", status_code=401)
