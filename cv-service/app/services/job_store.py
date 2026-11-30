"""
RETAILQ CV Service - Job Store
Persists each video processing job as a single JSON file under
settings.JOBS_DIR. This is deliberately dependency-free (no database)
for this foundation phase: one file per job, read-modify-write, safe
for the single-writer-per-job access pattern the pipeline uses (the
background task that owns a job is the only writer to that job's
file). A write is atomic (write to a temp file, then os.replace) so a
crash mid-write never leaves a corrupt/partial job record behind.
"""
import json
import os
import tempfile
from datetime import datetime, timezone
from typing import Any, Optional

from app.config import settings
from app.core.exceptions import ServiceError
from app.logger import logger


def _job_path(job_id: str) -> str:
    return os.path.join(settings.JOBS_DIR, f"{job_id}.json")


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def create_job(job_id: str, **fields: Any) -> dict:
    now = _now_iso()
    record = {
        "jobId": job_id,
        "status": "PENDING",
        "stage": "queued",
        "progress": 0,
        "errorMessage": None,
        "metadata": None,
        "frames": None,
        "createdAt": now,
        "updatedAt": now,
        **fields,
    }
    _write(job_id, record)
    logger.info(f"[job_store] created job {job_id}")
    return record


def update_job(job_id: str, **fields: Any) -> dict:
    record = get_job(job_id)
    record.update(fields)
    record["updatedAt"] = _now_iso()
    _write(job_id, record)
    return record


def mark_failed(job_id: str, error_message: str) -> dict:
    logger.error(f"[job_store] job {job_id} FAILED: {error_message}")
    return update_job(job_id, status="FAILED", stage="failed", errorMessage=error_message[:2000])


def mark_completed(job_id: str, **fields: Any) -> dict:
    record = update_job(job_id, status="PROCESSED", stage="completed", progress=100, **fields)
    logger.info(f"[job_store] job {job_id} PROCESSED")
    return record


def recover_stale_jobs() -> int:
    """Marks any jobs left in PENDING/PROCESSING from a previous crashed/restarted
    process as FAILED so they cannot stay stuck on Processing forever."""
    if not os.path.isdir(settings.JOBS_DIR):
        return 0
    recovered = 0
    for filename in os.listdir(settings.JOBS_DIR):
        if not filename.endswith(".json"):
            continue
        job_id = filename[:-5]
        job = get_job_or_none(job_id)
        if job and job.get("status") in ("PENDING", "PROCESSING"):
            mark_failed(
                job_id,
                "Video processing was interrupted because the CV service restarted. Please re-upload or retry.",
            )
            recovered += 1
    if recovered:
        logger.warning(f"[job_store] recovered {recovered} stale job(s) left in PENDING/PROCESSING")
    return recovered


def get_job(job_id: str) -> dict:
    path = _job_path(job_id)
    if not os.path.exists(path):
        raise ServiceError(f"Processing job '{job_id}' was not found", status_code=404)
    try:
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError as exc:
        raise ServiceError(f"Job record for '{job_id}' is corrupted: {exc}", status_code=500) from exc


def get_job_or_none(job_id: str) -> Optional[dict]:
    try:
        return get_job(job_id)
    except ServiceError:
        return None


def list_jobs(limit: int = 50) -> list[dict]:
    if not os.path.isdir(settings.JOBS_DIR):
        return []
    files = sorted(
        (f for f in os.listdir(settings.JOBS_DIR) if f.endswith(".json")),
        key=lambda f: os.path.getmtime(os.path.join(settings.JOBS_DIR, f)),
        reverse=True,
    )[:limit]
    jobs = []
    for f in files:
        try:
            with open(os.path.join(settings.JOBS_DIR, f), "r", encoding="utf-8") as fh:
                jobs.append(json.load(fh))
        except (json.JSONDecodeError, OSError):
            continue
    return jobs


def delete_job(job_id: str) -> None:
    """Removes the job record plus its uploaded video and extracted
    frames. Used for cleanup after a job fails, or on explicit request."""
    job = get_job_or_none(job_id)
    path = _job_path(job_id)
    if os.path.exists(path):
        os.remove(path)

    if job and job.get("storedFileName"):
        video_path = os.path.join(settings.UPLOAD_DIR, job["storedFileName"])
        if os.path.exists(video_path):
            os.remove(video_path)

    frames_dir = os.path.join(settings.FRAMES_DIR, job_id)
    if os.path.isdir(frames_dir):
        for name in os.listdir(frames_dir):
            os.remove(os.path.join(frames_dir, name))
        os.rmdir(frames_dir)

    logger.info(f"[job_store] deleted job {job_id} and its files")


def _write(job_id: str, record: dict) -> None:
    os.makedirs(settings.JOBS_DIR, exist_ok=True)
    path = _job_path(job_id)
    fd, tmp_path = tempfile.mkstemp(dir=settings.JOBS_DIR, prefix=f".{job_id}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(record, f, indent=2, default=str)
        os.replace(tmp_path, path)
    except Exception:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        raise
