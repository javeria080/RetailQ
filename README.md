# RETAILQ
### AI-Based Smart Retail Intelligence & Sales Optimization System

RETAILQ is a production-grade platform for **in-store retail businesses**
— supermarkets, grocery stores, departmental stores, pharmacies,
electronics shops — combining sales analytics, AI-driven insights, and
computer-vision-based store intelligence.

> **RETAILQ is NOT an e-commerce platform.** There is no online storefront,
> no "Add to Cart," and no customer-facing shopping experience. Sales data
> is imported from CSV/Excel files or entered by staff, and computer
> vision runs on uploaded CCTV/store footage — not live online browsing.

---

## 🧩 System Users

| Role      | Description                                                   |
|-----------|-----------------------------------------------------------------|
| **Admin**    | Full system access — manages users, stores, and configuration |
| **Manager**  | Operational access — inventory, sales, reports, AI insights   |
| **Cashier**  | Minimal, POS-focused access (future-ready)                    |

---

## 🏗️ Architecture Overview

RETAILQ is a **simple three-service local application** — a single
Node.js API backend, a React frontend, and two small Python services
for AI and computer vision. Everything runs directly on your machine
with `npm run dev` / `uvicorn` — no Docker, no cloud, no message
queues:

```
RETAILQ/
├── backend/         Node.js + Express + Prisma + MySQL  → Core API (auth, users, and every business module)
├── frontend/        React + Vite + Tailwind CSS + MUI    → Admin/Manager/Cashier web dashboard
├── ai-service/       Python + FastAPI                    → Sales forecasting, segmentation, recommendations, anomaly detection, insights
├── cv-service/       Python + FastAPI + OpenCV + YOLO     → CCTV/video analysis (visitor counts, dwell time, zones, heatmap)
├── shared/           Cross-service constants & contracts
├── README.md
└── INSTALLATION.md
```

### Why three separate services instead of one?
- The **backend** (Node/Express/Prisma) owns all relational data — users,
  inventory, sales, customers — and is the single source of truth queried by
  the frontend.
- The **AI service** (Python/FastAPI) is separate because the ML tooling it
  needs (pandas, scikit-learn, Prophet, XGBoost) belongs in Python's
  ecosystem, not Node's — there's no sensible way to run scikit-learn from
  JavaScript.
- The **CV service** (Python/FastAPI/OpenCV/YOLO) is separate for the same
  reason: OpenCV and Ultralytics YOLO are Python libraries.
- All three run as plain local processes (`npm run dev`, `uvicorn ... --reload`)
  on three different ports, and talk to each other over plain internal HTTP
  calls secured with a shared API key (see each service's `.env.example`).
  That's the whole trick — no container orchestration, no service mesh,
  nothing beyond "three programs on your laptop talking over localhost."

---

## 📐 Backend Architecture (Node.js)

The backend follows a strict **layered architecture** with the
**Repository Pattern**:

```
Route → Controller → Service → Repository → Prisma → MySQL
```

- **Routes** (`*.routes.js`) — define endpoints, apply middleware
  (auth, validation, rate limiting)
- **Controllers** (`*.controller.js`) — handle HTTP req/res only
- **Services** (`*.service.js`) — ALL business logic lives here
- **Repositories** (`*.repository.js`) — the ONLY layer allowed to
  call Prisma directly
- **DTOs** (`*.dto.js`) — shape data returned to the client (never leak
  password hashes, etc.)
- **Validation** (`*.validation.js`) — Zod schemas per module

### Cross-cutting concerns
| Concern            | Location                                             |
|---------------------|-------------------------------------------------------|
| Environment config   | `backend/src/config/env.js`                          |
| Database connection  | `backend/src/config/db.js` (Prisma singleton)         |
| Logging              | `backend/src/config/logger.js` (Winston, daily rotate) |
| Error handling        | `backend/src/middlewares/error.middleware.js`         |
| Authentication         | JWT access + refresh tokens, `auth.middleware.js`      |
| Authorization (RBAC)    | `role.middleware.js` (`authorize('ADMIN', 'MANAGER')`) |
| Request validation       | Zod schemas + `validate.middleware.js`                |
| Rate limiting              | `rateLimiter.middleware.js`                          |

### Authentication flow
1. `POST /api/v1/auth/login` → returns short-lived **access token**
   (JSON body) + long-lived **refresh token** (httpOnly cookie)
2. Frontend attaches `Authorization: Bearer <accessToken>` to every
   request
3. On `401`, the frontend axios interceptor automatically calls
   `POST /api/v1/auth/refresh-token` and retries the original request
4. Refresh tokens are stored (hashed reference) in the `refresh_tokens`
   table and can be revoked individually or all-at-once (`logout-all`)

---

## 🗄️ Database Architecture (MySQL via Prisma)

Phase 1 introduces the foundation tables. **Future modules must add new
tables/relations — never rename or remove these:**

| Table            | Purpose                                             |
|-------------------|--------------------------------------------------------|
| `users`            | Admin/Manager/Cashier accounts, roles, status         |
| `refresh_tokens`   | Active/revoked refresh tokens per session             |
| `audit_logs`       | System activity trail (login, future CRUD actions)    |

See `backend/prisma/schema.prisma` for the full schema.

---

## 🖥️ Frontend Architecture (React)

```
frontend/src/
├── api/            Axios client + per-module API wrappers
├── context/        Global state (AuthContext)
├── hooks/          Reusable hooks (useAuth)
├── routes/         Route registry + guards (PrivateRoute, RoleRoute)
├── layouts/         AuthLayout, MainLayout (sidebar shell)
├── pages/           Route-level screens, grouped by module
├── components/       Reusable UI building blocks
└── utils/            Shared frontend constants
```

- **State management:** React Context (`AuthContext`) for auth; future
  modules may introduce their own context or a state library as needed
  without breaking this pattern.
- **Routing:** `react-router-dom` v6, with `PrivateRoute` (auth-required)
  and `RoleRoute` (role-gated) wrapping protected routes.
- **Styling:** Tailwind CSS, with a shared `primary` color palette.

---

## 🤖 AI Service (Python / FastAPI)

Located in `ai-service/`. Implements the **AI Insights Module**: six
ML-driven features, each with training + prediction REST endpoints,
secured with a shared `X-Internal-Api-Key` header (called only by the
Node backend — see `backend/src/modules/ai-insights/ai.client.js`).

| Feature | Endpoint(s) | Approach | Library |
|---|---|---|---|
| Sales Forecasting | `POST /forecast/sales/train`, `POST /forecast/sales/predict` | Ensemble of additive trend/seasonality + lag-feature regression | Prophet, XGBoost |
| Inventory Prediction | `POST /forecast/inventory/predict` | Per-product demand forecast + safety stock / reorder point | XGBoost, NumPy |
| Customer Segmentation | `POST /segmentation/train` | RFM analysis, quintile-scored, clustered | scikit-learn (KMeans) |
| Product Recommendation | `POST /recommendation/train` | Item-based collaborative filtering on the co-purchase matrix | scikit-learn (cosine similarity) |
| Sales Anomaly Detection | `POST /anomalies/detect` | Statistical anomaly detection (IsolationForest) blended with retail-specific rules - flags transactions for human review, never a confirmed-fraud claim | scikit-learn (IsolationForest) |
| Business Insights | `POST /insights/generate` | Trend/anomaly statistics over recent sales | pandas, NumPy |

All six read source data directly from MySQL with pandas/SQLAlchemy and
write their results back into MySQL — reusing the existing `forecasts`
and `business_insights` tables for Sales Forecasting, Inventory
Prediction and Business Insights, and three new tables
(`customer_segments`, `product_recommendations`, `sales_anomalies`) plus a
`ml_models` training registry for the rest. See
`backend/prisma/schema.prisma` ("AI INSIGHTS MODULE" section) and
`ai-service/app/ml/` for the full implementation.

The Node backend exposes a matching read/trigger surface:
`POST /api/v1/ai-insights/train/:model`, `POST /api/v1/ai-insights/train-all`
(starts a background job - `202` + a job id - polled with
`GET /api/v1/ai-insights/jobs/:jobId` for live progress),
`GET /api/v1/ai-insights/summary` (combined dashboard widget data), plus
dedicated read APIs — `/customer-segments`, `/product-recommendations`,
`/sales-anomalies` (with a `PATCH /:id/review` workflow action), and
`/ml-models`. The frontend surfaces all of this on the **AI Insights**
page (`frontend/src/pages/retail/AiInsightsPage.jsx`).

## 🎥 Computer Vision Service (Python / FastAPI / OpenCV / PyTorch / Ultralytics YOLO)

Located in `cv-service/`. Implements the full upload -> analyze
pipeline: upload handling, format/content validation, metadata
extraction, frame extraction, YOLOv8 person tracking, store-zone
attribution, and result storage with status tracking and error
handling throughout. Supported formats: `.mp4`, `.avi`, `.mov`.

```
React dashboard --(multipart upload)--> Node backend
Node backend --(multipart, X-Internal-Api-Key)--> cv-service
cv-service: validate -> extract metadata -> respond 202
            -> (background) extract frames -> run YOLO person tracking
            -> compute zones/dwell-time/heatmap/queue -> mark PROCESSED/FAILED
Node backend polls GET /video/status/{jobId}, then calls
POST /videos/:id/sync-analytics to write the results into
VisitorAnalytics / HeatmapAnalytics / QueueAnalytics / TrackingAnalytics
so the dashboard reflects them like any other data source.
```

The cv-service **preloads its YOLO model at startup** through one shared,
thread-safe loader that is bounded by `MODEL_LOAD_TIMEOUT_SECONDS` (default
60), so a blocked/slow network can no longer leave a video stuck on
"Processing": uploads still work and analytics are simply marked unavailable
(see `cv-service/README.md` and the troubleshooting table in
`INSTALLATION.md`; for offline stores point `YOLO_MODEL_NAME` at a local file).

The cv-service has no database of its own - every job is a single
JSON file under `cv-service/app/storage/jobs/<job_id>.json`, which
doubles as both the status tracker and the final result record
(including its `analytics` block). See `cv-service/README.md` for the
full endpoint list and pipeline stage breakdown.

**What the analysis produces** (see
`cv-service/app/services/video_analyzer.py`): total visitor count
(distinct anonymous tracks), average dwell time, traffic level, peak
traffic window, most active store zone, a zone-by-zone traffic
breakdown (used as the heatmap), each visitor's movement path, and -
when a "Checkout" zone is configured - a simple queue-length/wait-time
estimate.

**What this honestly can and can't claim:**
- Detection is **person-only** (no face detection, no face
  recognition, no re-identification model) - it never determines who
  a person is.
- "Visitor count" is the number of distinct anonymous tracker ids seen
  in the sampled frames, not a guaranteed exact headcount - every
  result is returned with `isEstimate: true` for exactly this reason.
- Store zones are configurable rectangles in normalized (0-1) frame
  coordinates (`video_analyzer.DEFAULT_ZONES`), so the same shape works
  for any camera/resolution; a real deployment would replace the
  defaults with the store's actual floor plan.
- No demographic attributes are estimated anywhere in this pipeline.

> CV works on **uploaded CCTV/store video files** — not live customer
> browsing, and never on any e-commerce checkout flow (since none exists).
> It never claims to identify which individual customer purchased which
> product - visitor analytics and sales data are separate, aggregated
> data sources that the dashboard presents side by side.

---

## 🔐 Coding Standards

- No direct `process.env` / `os.environ` access outside config modules
- No direct database calls outside repository layers
- Every module: routes → controller → service → repository → validation → DTO
- All errors thrown as `ApiError` (Node) / `ServiceError` (Python) for
  consistent response shapes
- All list endpoints support pagination (`page`, `limit`) via the shared
  pagination utility
- Consistent response envelope everywhere:
  ```json
  { "success": true, "statusCode": 200, "message": "...", "data": { } }
  ```

---

## 🚀 Quick Start

See [`INSTALLATION.md`](./INSTALLATION.md) for full setup instructions.

```bash
# 1. Start MySQL locally (Windows: via MySQL Installer/Workbench; macOS/Linux: brew/apt)
#    then create the retailq_db database (see INSTALLATION.md)

# 2. Backend: install deps, run migrations, seed demo data, start the API
cd backend && npm install
cp .env.example .env   # fill in your local MySQL credentials
npm run prisma:migrate && npm run prisma:seed
npm run dev             # http://localhost:5000

# 3. AI service (new terminal)
cd ai-service && python -m venv venv && venv\Scripts\activate   # Windows; macOS/Linux: source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8001

# 4. CV service (new terminal)
cd cv-service && python -m venv venv && venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8002

# 5. Frontend (new terminal)
cd frontend && npm install && npm run dev   # http://localhost:5173
```

Default seeded accounts (see `backend/prisma/seed.js`):

| Role     | Email                 | Password        |
|----------|------------------------|------------------|
| Admin    | admin@retailq.com       | Admin@12345      |
| Manager  | manager@retailq.com     | Manager@12345    |
| Cashier  | cashier@retailq.com     | Cashier@12345    |

---

## 📌 Project Status

All modules are implemented end to end: Auth & RBAC, Core Retail Management,
Sales Import Center, AI Insights, AI Assistant and Computer Vision analytics.
The most recent engineering pass (see the QA report items) added, among other
things:

- **Sales integrity** - a sale can never exceed on-hand stock (checked in the
  service and enforced atomically in the transaction), and tax is computed
  server-side from each product's `taxRate`.
- **Notifications that actually fire** - low stock (when stock crosses the
  reorder level), new critical sales anomalies, and import / video outcomes.
  Notifications are personal: users only see their own.
- **Audit log viewer** (`/audit-logs`, ADMIN only) and **real report
  generation** (`POST /reports/generate` -> Excel/CSV, authenticated download).
- **Import Center** preview validates SALES files exactly like the real import,
  and imports abandoned by a crash/restart are recovered (`IMPORT_STALE_AFTER_MINUTES`).
- **Production safety** - the server refuses to boot in `NODE_ENV=production`
  with unset / default JWT or cookie secrets.
- **Frontend** - role-guarded routes, a responsive navigation drawer, debounced
  searching, server-searched product/customer pickers, and the access token kept
  in memory (the httpOnly refresh cookie restores the session on reload).

### Running the tests

```bash
cd backend    && npm test                                 # Jest
cd ai-service && python -m unittest discover -s tests -t .
cd cv-service && python -m unittest discover -s tests -t .
```

After pulling these changes run `npm run prisma:migrate` in `backend/` (a
data-only migration adds the `audit-logs:read` permission) and copy any new
variables from the `.env.example` files (`IMPORT_STALE_AFTER_MINUTES`,
`REPORTS_STORAGE_DIR`, `MODEL_LOAD_TIMEOUT_SECONDS`).
