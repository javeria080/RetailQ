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


class StreamStartRequest(BaseModel):
    source: str | None = None
    maxFrames: int | None = None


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
    status_data = live_stream.start_stream(source=req.source, max_frames=req.maxFrames)
    return {
        "success": True,
        "statusCode": 200,
        "message": "Live stream worker started",
        "data": status_data,
    }


@router.post("/stream/stop")
async def stream_stop():
    status_data = live_stream.stop_stream()
    return {
        "success": True,
        "statusCode": 200,
        "message": "Live stream worker stopped",
        "data": status_data,
    }

