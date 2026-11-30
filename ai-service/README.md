# RETAILQ AI Service

Python (FastAPI) microservice implementing the **AI Insights Module**:
Sales Forecasting, Inventory Prediction, Customer Segmentation, Product
Recommendation, Sales Anomaly Detection, and Business Insights.

It reads source data (sales, sale_items, products, customers, inventory)
directly from the same MySQL database the Node backend's Prisma client
manages, trains models with pandas/NumPy/scikit-learn/XGBoost/Prophet,
and writes predictions back into MySQL — either into the existing
`forecasts` / `business_insights` tables, or into three new tables
(`customer_segments`, `product_recommendations`, `sales_anomalies`) plus a
`ml_models` training registry. The Node backend never talks to ML
libraries directly; it only reads these tables via Prisma and triggers
training/prediction here over REST.

## Endpoints (all under `/api/v1`, require `X-Internal-Api-Key` header)

| Method | Path | Feature |
|---|---|---|
| POST | `/forecast/sales/train` | Sales Forecasting - train (Prophet + XGBoost) |
| POST | `/forecast/sales/predict` | Sales Forecasting - generate & store forecast |
| POST | `/forecast/inventory/predict` | Inventory Prediction - train + predict + reorder alerts |
| POST | `/segmentation/train` | Customer Segmentation - RFM + KMeans |
| POST | `/recommendation/train` | Product Recommendation - item-based CF |
| POST | `/anomalies/detect` | Sales Anomaly Detection - IsolationForest + rules (potential anomalies for review, never a fraud claim) |
| POST | `/insights/generate` | Business Insights - statistical trend analysis |
| GET | `/models` | Model training registry |
| GET | `/health` | Health check (no auth) |

## Run locally
```bash
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env       # set DATABASE_URL to the same MySQL instance as backend/.env
uvicorn app.main:app --reload --port 8001
```

## Project layout
```
app/
├── main.py            FastAPI app entry point
├── config.py           Settings (env vars)
├── db.py               SQLAlchemy engine + pandas/execute helpers
├── logger.py            Loguru logging
├── core/
│   ├── exceptions.py    ServiceError + global exception handlers
│   └── security.py      Internal API key auth dependency
├── ml/                  One module per AI feature (train + predict)
│   ├── registry.py        Model training-run tracking (ml_models table)
│   ├── sales_forecasting.py
│   ├── inventory_prediction.py
│   ├── customer_segmentation.py
│   ├── product_recommendation.py
│   ├── anomaly_detection.py
│   └── business_insights.py
├── api/v1/               One router per feature, mounted in routes.py
└── storage/models/        Persisted model artifacts (joblib)
```

## Notes
- Sales Forecasting and Inventory Prediction reuse the **existing**
  `forecasts` table (`ForecastType.SALES_FORECAST` /
  `DEMAND_FORECAST` / `INVENTORY_FORECAST`); Business Insights reuses
  the **existing** `business_insights` table. No schema changes were
  needed for those three features.
- Every `train_and_predict()` / `train()` call writes a row to
  `ml_models` (status `TRAINING` → `READY`/`FAILED`) so training runs
  are auditable from the dashboard without needing to read service logs.
- Training requires a minimum amount of historical data
  (`MIN_TRAINING_ROWS`, default 20) — import more sales data first if a
  training call raises a "not enough history" error.

## Concurrency note

Every ML route is a plain `def` (not `async def`), so FastAPI runs it in its
worker threadpool: a long training call no longer blocks the event loop (or
`/health`). Keep new ML routes the same way - `tests/test_routes_do_not_block.py`
fails if one becomes `async def`.

## Tests

```bash
python -m unittest discover -s tests -t .
```
