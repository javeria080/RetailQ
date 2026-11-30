"""
RETAILQ AI Service - FastAPI Application Entry Point
Run: uvicorn app.main:app --reload --port 8001
"""
from contextlib import asynccontextmanager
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


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info(f"{settings.SERVICE_NAME} started in {settings.ENVIRONMENT} mode on port {settings.PORT}")
    problems = []
    if not settings.INTERNAL_API_KEY:
        problems.append("INTERNAL_API_KEY is empty (every request will be rejected)")
    if not settings.DATABASE_URL:
        problems.append("DATABASE_URL is empty (training/prediction cannot read or write MySQL)")
    for problem in problems:
        logger.error(f"[config] {problem}")
    if problems and settings.is_production:
        raise RuntimeError("Refusing to start in production with missing configuration: " + "; ".join(problems))
    yield
    logger.info(f"{settings.SERVICE_NAME} shutting down")


app = FastAPI(
    title="RETAILQ AI Service",
    description="AI/ML microservice for Smart Retail Intelligence & Sales Optimization",
    version="1.0.0",
    lifespan=lifespan,
)

# This service is called only by the Node backend (server-to-server), so CORS is
# off unless origins are explicitly configured. Never combine "*" with credentials.
if settings.cors_origins_list:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "X-Internal-Api-Key"],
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
        "phase": "AI Insights Module - Sales Forecasting, Inventory Prediction, "
        "Customer Segmentation, Product Recommendation, Sales Anomaly Detection, Business Insights",
    }
