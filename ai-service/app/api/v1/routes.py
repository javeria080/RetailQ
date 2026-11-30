"""
RETAILQ AI Service - Central API Router
Future ML modules (demand forecasting, sales anomaly detection,
price optimization, recommendation engine) register their routers
here without disturbing existing paths.
"""
from fastapi import APIRouter
from app.api.v1 import health, forecasting, segmentation, recommendation, anomalies, insights, models, assistant

api_router = APIRouter()
api_router.include_router(health.router, tags=["Health"])

# ---- AI Insights Module ----
api_router.include_router(forecasting.router, prefix="/forecast", tags=["Forecasting"])
api_router.include_router(segmentation.router, prefix="/segmentation", tags=["Customer Segmentation"])
api_router.include_router(recommendation.router, prefix="/recommendation", tags=["Product Recommendation"])
api_router.include_router(anomalies.router, prefix="/anomalies", tags=["Sales Anomaly Detection"])
api_router.include_router(insights.router, prefix="/insights", tags=["Business Insights"])
api_router.include_router(models.router, prefix="/models", tags=["Model Registry"])

# ---- AI Assistant Module (chatbot) ----
api_router.include_router(assistant.router, prefix="/assistant", tags=["AI Assistant"])
