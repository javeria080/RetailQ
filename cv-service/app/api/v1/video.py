"""
RETAILQ CV Service - Video Processing Routes
POST /upload            - upload + validate + extract metadata (sync),
                           then schedule frame extraction (async)
GET  /status/{job_id}    - poll current status/stage
GET  /result/{job_id}    - full result once PROCESSED/FAILED
GET  /jobs               - recent jobs (diagnostics/dashboard)
DELETE /{job_id}         - remove a job's files + record
GET  /yolo/status        - YOLO/PyTorch environment check (no inference), see yolo_detector.py
"""
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, Query, UploadFile, status
from fastapi.responses import FileResponse

from pydantic import BaseModel

from app.core.exceptions import ServiceError
from app.core.security import require_internal_api_key
from app.services import live_stream, yolo_detector
from app.services.video_processor import video_processor_service

router = APIRouter(dependencies=[Depends(require_internal_api_key)])


class StreamTestRequest(BaseModel):
    sourceType: str | None = "RTSP"
    streamUrl: str
    username: str | None = None
    password: str | None = None


class StreamStartRequest(BaseModel):
    source: str | None = None
    sourceType: str | None = None
    username: str | None = None
    password: str | None = None
    frameSkip: int | None = None
    maxFrames: int | None = None
    zones: dict | None = None
    lineConfig: dict | None = None
    storeRawVideo: bool = False


class BrowserFramesRequest(BaseModel):
    frames: list[str]
    intervalSeconds: float = 1.0
    zones: dict | None = None
    lineConfig: dict | None = None


@router.post("/upload", status_code=status.HTTP_202_ACCEPTED)
async def upload_video(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    zones: str | None = Form(default=None),
    lineConfig: str | None = Form(default=None),
):
    try:
        job = await video_processor_service.handle_upload(file, zones_raw=zones, line_config_raw=lineConfig)
    except ValueError as exc:
        raise ServiceError(str(exc), status_code=400) from exc

    background_tasks.add_task(video_processor_service.process_frames_background, job["jobId"])

    return {
        "success": True,
        "statusCode": 202,
        "message": "Video accepted. Frame extraction is running in the background.",
        "data": job,
    }


@router.get("/status/{job_id}")
async def get_status(job_id: str):
    job = video_processor_service.get_status(job_id)
    return {"success": True, "statusCode": 200, "message": "Job status fetched successfully", "data": job}


@router.get("/result/{job_id}")
async def get_result(job_id: str):
    job = video_processor_service.get_result(job_id)
    return {"success": True, "statusCode": 200, "message": "Job result fetched successfully", "data": job}


@router.get("/{job_id}/preview-frame")
async def get_preview_frame(job_id: str):
    path = video_processor_service.get_preview_frame_path(job_id)
    return FileResponse(path, media_type="image/jpeg")


@router.get("/jobs")
async def list_jobs(limit: int = Query(default=50, gt=0, le=200)):
    jobs = video_processor_service.list_jobs(limit=limit)
    return {"success": True, "statusCode": 200, "message": "Jobs fetched successfully", "data": jobs}


@router.delete("/{job_id}")
async def delete_job(job_id: str):
    video_processor_service.delete_job(job_id)
    return {"success": True, "statusCode": 200, "message": "Job deleted successfully", "data": None}


@router.get("/yolo/status")
def yolo_status():
    # Plain `def` (runs in the threadpool): the first call loads the model,
    # which is blocking and must not stall the event loop.
    result = yolo_detector.get_status()
    return {"success": True, "statusCode": 200, "message": "YOLO environment status", "data": result}


@router.post("/stream/test")
def stream_test(payload: StreamTestRequest):
    # Plain `def` runs in FastAPI threadpool so OpenCV VideoCapture timeouts don't block the event loop.
    result = live_stream.test_stream_connection(
        source_type=payload.sourceType,
        stream_url=payload.streamUrl,
        username=payload.username,
        password=payload.password,
    )
    return {
        "success": True,
        "statusCode": 200,
        "message": result.get("message") or "Connection test finished",
        "data": result,
    }


@router.get("/stream/status")
async def stream_status():
    return {
        "success": True,
        "statusCode": 200,
        "message": "Live stream status fetched successfully",
        "data": live_stream.get_stream_status(),
    }


@router.post("/stream/start")
async def stream_start(payload: StreamStartRequest | None = None):
    req = payload or StreamStartRequest()
    status_data = live_stream.start_stream(
        source=req.source,
        source_type=req.sourceType,
        username=req.username,
        password=req.password,
        frame_skip=req.frameSkip,
        max_frames=req.maxFrames,
        zones=req.zones,
        line_config=req.lineConfig,
        store_raw_video=req.storeRawVideo,
    )
    return {
        "success": True,
        "statusCode": 200,
        "message": "Live stream worker started",
        "data": status_data,
    }


@router.post("/stream/stop")
def stream_stop():
    status_data = live_stream.stop_stream()
    return {
        "success": True,
        "statusCode": 200,
        "message": "Live stream worker stopped",
        "data": status_data,
    }


@router.post("/stream/analyze-frames")
def stream_analyze_frames(payload: BrowserFramesRequest):
    job = live_stream.analyze_browser_frames(
        frames_b64=payload.frames,
        interval_seconds=payload.intervalSeconds,
        zones=payload.zones,
        line_config=payload.lineConfig,
    )
    return {
        "success": True,
        "statusCode": 201,
        "message": "Webcam frames analyzed successfully",
        "data": job,
    }

