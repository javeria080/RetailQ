"""
RETAILQ AI Service - Forecasting Routes
Sales Forecasting: POST /forecast/sales/train, /forecast/sales/predict
Inventory Prediction: POST /forecast/inventory/predict (train+predict
combined - see app/ml/inventory_prediction.py docstring for why).
"""
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.security import require_internal_api_key
from app.ml import sales_forecasting, inventory_prediction

router = APIRouter(dependencies=[Depends(require_internal_api_key)])

# NOTE (concurrency): the ML handlers below are plain `def`, not `async def`,
# on purpose. Prophet / XGBoost / KMeans / IsolationForest / FAISS /
# embeddings / the OpenAI call are all blocking, CPU- or network-bound
# calls. FastAPI/Starlette runs a plain `def` handler in its worker
# threadpool, so a long training job no longer freezes the event loop
# (and with it /health and every other request). Do not turn these back
# into `async def` unless the body is wrapped in `run_in_threadpool`.


class SalesTrainRequest(BaseModel):
    productId: Optional[str] = Field(default=None, description="Train a per-product demand model instead of overall revenue")


class SalesPredictRequest(BaseModel):
    productId: Optional[str] = None
    horizonDays: Optional[int] = Field(default=None, gt=0, le=180)


class InventoryPredictRequest(BaseModel):
    horizonDays: Optional[int] = Field(default=None, gt=0, le=90)


@router.post("/sales/train")
def train_sales_forecast(payload: SalesTrainRequest):
    result = sales_forecasting.train(product_id=payload.productId)
    return {"success": True, "statusCode": 200, "message": "Sales forecasting model trained", "data": result}


@router.post("/sales/predict")
def predict_sales_forecast(payload: SalesPredictRequest):
    rows = sales_forecasting.generate_forecast(product_id=payload.productId, horizon_days=payload.horizonDays)
    return {
        "success": True,
        "statusCode": 200,
        "message": f"Generated {len(rows)}-day sales forecast",
        "data": {"count": len(rows)},
    }


@router.post("/inventory/predict")
def predict_inventory(payload: InventoryPredictRequest):
    result = inventory_prediction.train_and_predict(horizon_days=payload.horizonDays)
    return {"success": True, "statusCode": 200, "message": "Inventory prediction complete", "data": result}
