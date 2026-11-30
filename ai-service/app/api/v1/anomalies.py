"""
RETAILQ AI Service - Sales Anomaly Detection Routes
"""
from fastapi import APIRouter, Depends

from app.core.security import require_internal_api_key
from app.ml import anomaly_detection

router = APIRouter(dependencies=[Depends(require_internal_api_key)])

# NOTE (concurrency): the ML handlers below are plain `def`, not `async def`,
# on purpose. Prophet / XGBoost / KMeans / IsolationForest / FAISS /
# embeddings / the OpenAI call are all blocking, CPU- or network-bound
# calls. FastAPI/Starlette runs a plain `def` handler in its worker
# threadpool, so a long training job no longer freezes the event loop
# (and with it /health and every other request). Do not turn these back
# into `async def` unless the body is wrapped in `run_in_threadpool`.


@router.post("/detect")
def detect_anomalies():
    result = anomaly_detection.train_and_predict()
    return {"success": True, "statusCode": 200, "message": "Sales anomaly scan complete", "data": result}
