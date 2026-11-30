# RETAILQ — Installation Guide

RETAILQ is designed to run **locally on a normal laptop** (Windows,
macOS, or Linux) — no Docker, no cloud account, no container
orchestration. This guide sets up all four services: the Node.js
backend, the React frontend, the Python AI service, and the Python
Computer Vision service, backed by a local MySQL database.

---

## 1. Prerequisites

| Tool     | Minimum Version | Notes                                             |
|----------|------------------|----------------------------------------------------|
| Node.js  | 18.x             | Backend + Frontend. [nodejs.org](https://nodejs.org) |
| Python   | 3.11             | AI service + CV service. [python.org](https://python.org) |
| MySQL    | 8.0              | [MySQL Installer for Windows](https://dev.mysql.com/downloads/installer/), or `brew install mysql` / `apt install mysql-server` |
| Git      | any recent       | To clone/manage the project                        |

**Windows users:** during the MySQL installer, note the root password
you set — you'll need it for step 2. A C/C++ compiler is also needed
for the AI service's Prophet dependency (step 3.4) — install
["Desktop development with C++"](https://visualstudio.microsoft.com/visual-cpp-build-tools/)
via Visual Studio Build Tools (free), or use WSL2 with a standard
Linux toolchain if you prefer.

---

## 2. MySQL Database

Open a MySQL shell (`mysql -u root -p`) and run:

```sql
CREATE DATABASE retailq_db;
CREATE USER 'retailq_user'@'localhost' IDENTIFIED BY 'retailq_password';
GRANT ALL PRIVILEGES ON retailq_db.* TO 'retailq_user'@'localhost';
FLUSH PRIVILEGES;
```

(Use your own password instead of `retailq_password` if you prefer —
just keep it in sync with `backend/.env` and `ai-service/.env` below.)

---

## 3. Backend (Node.js + Express + Prisma)

```bash
cd backend
cp .env.example .env
# Edit .env: set DATABASE_URL to match step 2, plus JWT secrets

npm install
npm run prisma:generate
npm run prisma:migrate      # creates all tables
npm run prisma:seed         # creates default Admin/Manager/Cashier users + demo data

npm run dev                 # starts on http://localhost:5000
```

Verify: `GET http://localhost:5000/api/v1/health` → should return
`{ "success": true, "message": "RETAILQ API is healthy" }`

---

## 4. Frontend (React + Vite)

```bash
cd frontend
cp .env.example .env
# Edit .env: set VITE_API_BASE_URL to your backend URL (default is fine)

npm install
npm run dev                 # starts on http://localhost:5173
```

Visit **http://localhost:5173** and log in with one of the seeded
accounts below.

---

## 5. AI Service (Python + FastAPI)

```bash
cd ai-service
python -m venv venv
source venv/bin/activate     # Windows: venv\Scripts\activate

pip install -r requirements.txt
cp .env.example .env
# Edit .env: DATABASE_URL should point at the same MySQL database as backend/.env

# Note (Windows / prophet==1.1.5): RETAILQ automatically configures
# Prophet's bundled CmdStan runtime (`prophet_model.bin` + TBB DLLs)
# at runtime in `app/ml/forecasting_core.py`, so `prophet` works out
# of the box after `pip install -r requirements.txt` without compiling
# CmdStan from source. Only run `install_cmdstan` if using a Python
# build or Prophet wheel without a bundled `stan_model` binary:
# python -m cmdstanpy.install_cmdstan --compiler

uvicorn app.main:app --reload --port 8001
```

Verify: `GET http://localhost:8001/api/v1/health`

The AI Assistant (chat) works out of the box using a keyword-based
fallback with no external API key. If you want LLM-backed answers,
add an `OPENAI_API_KEY` to `ai-service/.env` and install the optional
extras: `pip install langchain langchain-openai langchain-community
faiss-cpu sentence-transformers` (already listed, commented, at the
bottom of `requirements.txt`).

---

## 6. Computer Vision Service (Python + FastAPI + OpenCV + YOLO)

```bash
cd cv-service
python -m venv venv
source venv/bin/activate     # Windows: venv\Scripts\activate

pip install -r requirements.txt
cp .env.example .env

uvicorn app.main:app --reload --port 8002
```

Verify: `GET http://localhost:8002/api/v1/health`

Test video upload + analysis with any short `.mp4` clip:
```bash
curl -X POST http://localhost:8002/api/v1/video/upload \
  -F "file=@/path/to/sample-cctv-clip.mp4"
```
The response includes a `jobId` — poll
`GET /api/v1/video/status/{jobId}` until `status` is `COMPLETED`,
then `GET /api/v1/video/analysis/{jobId}` for the full visitor
count, dwell time, zone, and heatmap results.

**First run downloads the YOLOv8n weights (~6MB) automatically** from
Ultralytics — this needs an internet connection once; after that the
weights are cached locally and detection works fully offline.

---

## 7. Default Seeded Accounts

| Role     | Email                 | Password        |
|----------|------------------------|------------------|
| Admin    | admin@retailq.com       | Admin@12345      |
| Manager  | manager@retailq.com     | Manager@12345    |
| Cashier  | cashier@retailq.com     | Cashier@12345    |

> ⚠️ Change these credentials before using the app with any real data.

---

## 8. Running Backend Tests

```bash
cd backend
npm test
```

---

## 9. Environment Variable Reference

Each service has a `.env.example` file documenting every required
variable:
- `backend/.env.example`
- `frontend/.env.example`
- `ai-service/.env.example`
- `cv-service/.env.example`

Never commit real `.env` files — they are excluded via `.gitignore`.

---

## 10. Troubleshooting

| Issue | Fix |
|---|---|
| `P1001: Can't reach database server` | Confirm MySQL is running and `DATABASE_URL` matches its credentials |
| `401 Unauthorized` on every request | Ensure the frontend sends `Authorization: Bearer <token>` and cookies are enabled (`withCredentials: true`) |
| CORS errors in browser console | Confirm `CORS_ORIGIN` in `backend/.env` matches the frontend's URL |
| CV service: `ImportError: libGL.so.1` (Linux only) | Install your distro's OpenGL runtime package: `apt install libgl1 libglib2.0-0` (Debian/Ubuntu) or the equivalent for your distro. Not needed on Windows/macOS. |
| `RuntimeError: CmdStan installation not found` / `stan_backend` error (AI service) | `forecasting_core.py` auto-configures `prophet==1.1.5`'s bundled `prophet_model.bin` and TBB runtime DLLs (`_prepare_prophet_cmdstan_env()`). If using a wheel without a bundled binary, run `python -m cmdstanpy.install_cmdstan --compiler`; otherwise the forecaster automatically falls back to XGBoost (`>= 60` days) or the weekday baseline. |
| A video stays stuck on "Processing" for many minutes and never finishes | The CV service downloads its YOLO model (`yolov8n.pt`) from the internet the first time it loads it (it preloads the model when the service starts). On a slow/restricted/offline network, this now times out after 60s (`MODEL_LOAD_TIMEOUT_SECONDS` in `cv-service/.env`) and the video still completes — with frames extracted but analytics marked unavailable — instead of hanging forever. Check the cv-service terminal log for `[yolo_detector]` lines at startup, or call `GET /api/v1/video/yolo/status` directly, to see the exact error. For a deployment with no reliable internet, download `yolov8n.pt` once and set `YOLO_MODEL_NAME` to its local file path (see `cv-service/.env.example`) so no network call ever happens at runtime. |
| AI service forecast/segmentation endpoints return "not enough data" | Make sure you've imported or seeded enough sales history first (see Sales Import Center in the app, or re-run `npm run prisma:seed`) |

---

## 11. Project Status

Core Retail Management, the Sales Import Center, the Business
Intelligence Dashboard, the AI Insights module (forecasting,
segmentation, recommendations, anomaly detection, business insights),
the AI Assistant, and CCTV video analysis (visitor counting, dwell
time, zones, heatmap) are all implemented — see `README.md` →
"Project Status" for the full module list.
