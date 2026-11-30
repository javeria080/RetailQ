"""
RETAILQ AI Service - Customer Segmentation Routes
Train + predict happen together here (see app/ml/customer_segmentation.py) -
there's no separate "predict" step because RFM has to be recomputed
from the same fresh sales window the clustering was trained on anyway.
"""
from fastapi import APIRouter, Depends

from app.core.security import require_internal_api_key
from app.ml import customer_segmentation

router = APIRouter(dependencies=[Depends(require_internal_api_key)])

# NOTE (concurrency): the ML handlers below are plain `def`, not `async def`,
# on purpose. Prophet / XGBoost / KMeans / IsolationForest / FAISS /
# embeddings / the OpenAI call are all blocking, CPU- or network-bound
# calls. FastAPI/Starlette runs a plain `def` handler in its worker
# threadpool, so a long training job no longer freezes the event loop
# (and with it /health and every other request). Do not turn these back
# into `async def` unless the body is wrapped in `run_in_threadpool`.


@router.post("/train")
def train_segmentation():
    result = customer_segmentation.train_and_predict()
    return {"success": True, "statusCode": 200, "message": "Customer segmentation complete", "data": result}
