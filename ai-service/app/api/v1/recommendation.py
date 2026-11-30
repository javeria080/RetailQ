"""
RETAILQ AI Service - Product Recommendation Routes
"""
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.security import require_internal_api_key
from app.ml import product_recommendation

router = APIRouter(dependencies=[Depends(require_internal_api_key)])

# NOTE (concurrency): the ML handlers below are plain `def`, not `async def`,
# on purpose. Prophet / XGBoost / KMeans / IsolationForest / FAISS /
# embeddings / the OpenAI call are all blocking, CPU- or network-bound
# calls. FastAPI/Starlette runs a plain `def` handler in its worker
# threadpool, so a long training job no longer freezes the event loop
# (and with it /health and every other request). Do not turn these back
# into `async def` unless the body is wrapped in `run_in_threadpool`.


class RecommendationTrainRequest(BaseModel):
    topN: Optional[int] = Field(default=None, gt=0, le=20)


@router.post("/train")
def train_recommendations(payload: RecommendationTrainRequest):
    result = product_recommendation.train_and_predict(top_n=payload.topN)
    return {"success": True, "statusCode": 200, "message": "Product recommendations generated", "data": result}
