"""
RETAILQ Computer Vision Service - FastAPI Application Entry Point
Run: uvicorn app.main:app --reload --port 8002
"""
from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError

from app.config import settings
from app.logger import logger
from app.core.exceptions import (
    ServiceError,
    service_error_handler,
    validation_exception_handler,
    unhandled_exception_handler,
)
from app.api.v1.routes import api_router
from app.services import job_store
from app.services.yolo_detector import get_model as preload_yolo_model

app = FastAPI(
    title="RETAILQ Computer Vision Service",
    description="CCTV/store video analysis microservice for Smart Retail Intelligence",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_exception_handler(ServiceError, service_error_handler)
app.add_exception_handler(RequestValidationError, validation_exception_handler)
app.add_exception_handler(Exception, unhandled_exception_handler)

app.include_router(api_router, prefix=settings.API_PREFIX)


@app.get("/", status_code=status.HTTP_200_OK)
async def root():
    return {
        "success": True,
        "message": f"{settings.SERVICE_NAME} is running",
        "phase": "Upload, frame extraction, and YOLO-based visitor/zone/heatmap analysis "
        "(see /api/v1/video/yolo/status for whether the detection model loaded)",
    }


@app.on_event("startup")
async def on_startup():
    logger.info(f"{settings.SERVICE_NAME} started in {settings.ENVIRONMENT} mode on port {settings.PORT}")
    job_store.recover_stale_jobs()

    # Load (and, if needed, download) the YOLO model once at startup
    # rather than on the first video a user uploads. It goes through the
    # shared, thread-safe, timeout-bounded loader in yolo_detector.py -
    # the same instance video_analyzer.py and /yolo/status reuse. This way, a slow
    # or blocked network connection is visible immediately in THIS
    # service's own startup logs - not discovered later as a video
    # stuck on "Processing" with no explanation.
    logger.info(f"Preloading YOLO model '{settings.YOLO_MODEL_NAME}' (timeout {settings.MODEL_LOAD_TIMEOUT_SECONDS}s)...")
    model = preload_yolo_model()
    if model is None:
        logger.warning(
            "YOLO model failed to preload - video uploads will still be accepted and frames still "
            "extracted, but analytics (visitor count/zones/heatmap) will be unavailable until this is "
            "fixed. Check GET /api/v1/video/yolo/status for the exact error."
        )
    else:
        logger.info("YOLO model preloaded successfully - ready to analyze videos.")


@app.on_event("shutdown")
async def on_shutdown():
    logger.info(f"{settings.SERVICE_NAME} shutting down")
