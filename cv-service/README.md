# RETAILQ Computer Vision Service

Python (FastAPI + OpenCV + PyTorch/Ultralytics YOLO) microservice
responsible for CCTV/store video ingestion and processing.

> **Current scope: upload -> validate -> extract -> analyze.**
> Upload handling, validation, metadata extraction, frame extraction,
> YOLOv8 person tracking, store-zone attribution (dwell time, heatmap,
> optional queue estimate), and result storage/status tracking are all
> implemented. See `app/services/video_analyzer.py` for the analysis
> itself and its documented honesty constraints (person-only detection,
> results marked as estimates, no re-identification).

## How it fits together

```
React dashboard --(multipart upload)--> Node backend
Node backend --(multipart, X-Internal-Api-Key)--> CV service
CV service: validate -> extract metadata -> respond 202
            -> (background) extract frames -> run YOLO person tracking
            -> compute zones/dwell-time/heatmap/queue -> mark PROCESSED/FAILED
Node backend polls GET /video/status/{jobId}, then POSTs
/videos/:id/sync-analytics to write the results into its own
VisitorAnalytics/HeatmapAnalytics/QueueAnalytics/TrackingAnalytics
tables so the dashboard reflects them.
```

The CV service has no database — every job is a single JSON file
under `app/storage/jobs/<job_id>.json`, updated in place as the
pipeline progresses. That file **is** both the status tracker and the
final result record.

## Supported video formats
`.mp4`, `.avi`, `.mov` (configurable via `ALLOWED_VIDEO_EXTENSIONS`).

## Endpoints (all under `/api/v1/video`, require `X-Internal-Api-Key`)

| Method | Path | Purpose |
|---|---|---|
| POST | `/upload` | Upload a video (multipart `file`). Validates, extracts metadata synchronously, returns `202` immediately, then extracts frames in the background. |
| GET | `/status/{job_id}` | Current status/stage of a processing job. |
| GET | `/result/{job_id}` | Full result (metadata + frame extraction summary + YOLO analytics) once `PROCESSED` or `FAILED`. `409` if still processing. |
| GET | `/jobs?limit=50` | Recent jobs (diagnostics/dashboard). |
| DELETE | `/{job_id}` | Remove a job's record, uploaded video, and extracted frames. |
| GET | `/yolo/status` | Environment check - reports whether the shared YOLO model loaded (it is preloaded at startup) and whether PyTorch/YOLO is functional, without running it on any video. |

## Pipeline stages

`status` mirrors the Node backend's `VideoStatus` enum exactly
(`PENDING` / `PROCESSING` / `PROCESSED` / `FAILED`); `stage` adds
finer detail:

```
queued -> validating -> extracting_metadata -> extracting_frames -> completed
                                                                   \-> failed
```

1. **Upload handling** - the file is streamed to disk in 1MB chunks
   (`app/services/video_processor.py`), never fully buffered in
   memory, with the size limit enforced while streaming.
2. **Video validation** (`app/services/video_validator.py`) -
   extension whitelist, size limit, and content decodability (OpenCV
   must actually open the file and read a real frame - catches
   corrupted uploads and mislabeled non-video files).
3. **Metadata extraction** (`app/services/metadata_extractor.py`) -
   duration, fps, frame count, resolution, codec.
4. **Frame extraction** (`app/services/frame_extractor.py`) - samples
   one frame every `FRAME_EXTRACTION_INTERVAL_SECONDS` (default 2s),
   capped at `MAX_FRAMES_PER_VIDEO` (default 150), saved as JPEGs
   under `app/storage/frames/<job_id>/`.
5. **Result storage** - the job JSON file itself; `GET /result/{id}`
   returns it once the pipeline finishes.

Every stage's failures are caught, logged, and written to the job's
`errorMessage` with partial files cleaned up - the pipeline never
leaves an upload in a silently broken state.

## The YOLO model: one shared, preloaded, time-bounded instance

`app/services/yolo_detector.py` owns the single YOLO model for the whole
process. The service **preloads it at startup** (see `on_startup` in
`app/main.py`), and the video analyzer and `GET /yolo/status` reuse that same
instance - the weights are never loaded twice, and the load is thread-safe.

If `YOLO_MODEL_NAME` is not already a downloaded file, Ultralytics downloads it
over the network, which has no timeout of its own and can hang on a store
network with no/slow internet. The load is therefore bounded by
`MODEL_LOAD_TIMEOUT_SECONDS` (default 60): on timeout or any other failure the
service **keeps running** - uploads are still accepted and frames still
extracted, but analytics are marked unavailable (`/yolo/status` shows the exact
error). For a store deployment without reliable internet, download `yolov8n.pt`
once and set `YOLO_MODEL_NAME` to its local file path (see `.env.example`).

## Run locally
```bash
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env
uvicorn app.main:app --reload --port 8002
```

## Project layout
```
app/
├── main.py                FastAPI app entry point
├── config.py                Settings (env vars, storage paths)
├── logger.py                 Loguru logging
├── core/
│   ├── exceptions.py          ServiceError + global exception handlers
│   └── security.py            Internal API key auth dependency
├── models/schemas.py           Pydantic job/status/result schemas
├── services/
│   ├── job_store.py             JSON-file job/status/result store
│   ├── video_validator.py        Extension/size/content validation
│   ├── metadata_extractor.py      Duration/fps/resolution/codec (OpenCV)
│   ├── frame_extractor.py         Time-sampled frame extraction (OpenCV)
│   ├── yolo_detector.py            Shared YOLO model loader + environment check (GET /yolo/status)
│   ├── video_analyzer.py           YOLO person tracking + zone/dwell/heatmap/queue analysis
│   └── video_processor.py          Orchestrates the full pipeline (extract -> analyze)
├── api/v1/video.py               Upload/status/result/jobs routes
└── storage/
    ├── uploads/                    Original uploaded video files
    ├── frames/<job_id>/             Extracted frames (temp processing storage)
    └── jobs/<job_id>.json            Status + result record
```

## Tests

```bash
python -m unittest discover -s tests -t .
```

The suite fakes the `ultralytics` package, so no model is downloaded.
