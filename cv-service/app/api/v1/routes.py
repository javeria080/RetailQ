"""
RETAILQ CV Service - Central API Router
Future CV modules (footfall counting, queue detection, shelf/stock
monitoring, heatmap generation) register their routers here.
"""
from fastapi import APIRouter
from app.api.v1 import health, video

api_router = APIRouter()
api_router.include_router(health.router, tags=["Health"])
api_router.include_router(video.router, prefix="/video", tags=["Video"])

# Future module routers mount here, e.g.:
# from app.api.v1 import footfall
# api_router.include_router(footfall.router, prefix="/footfall", tags=["Footfall"])
