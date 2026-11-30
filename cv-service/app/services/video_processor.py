"""
RETAILQ CV Service - Video Processing Pipeline
Orchestrates the full upload -> validate -> extract-metadata ->
extract-frames -> analyze pipeline.

Flow:
  1. handle_upload() - streams the incoming file to disk in chunks
     (never buffers the whole file in memory), enforcing the size
     limit WHILE streaming. Validates extension before saving and
     content decodability + extracts metadata right after, so the
     caller gets metadata back in the same request. Creates the job
     record and returns it with status=PROCESSING.
  2. process_frames_background() - runs in a FastAPI BackgroundTask
     after the response is sent: extracts frames, runs YOLO person
     tracking + zone/dwell/heatmap analysis over them (see
     video_analyzer.py), and marks the job PROCESSED or FAILED.
Every failure path cleans up partial files and records a clear
errorMessage on the job so the Node backend (and the dashboard) can
show the user exactly what went wrong.
"""
import glob
import json
import os
import time
import uuid

from fastapi import UploadFile

from app.config import settings
from app.core.exceptions import ServiceError
from app.logger import logger
from app.services import frame_extractor, job_store, metadata_extractor, video_validator, video_analyzer


class VideoProcessorService:
    def __init__(self):
        os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
        os.makedirs(settings.FRAMES_DIR, exist_ok=True)
        os.makedirs(settings.JOBS_DIR, exist_ok=True)

    # ------------------------------------------------------------
    # Stage 1: upload + validate + metadata (synchronous, fast)
    # ------------------------------------------------------------
    async def handle_upload(
        self, file: UploadFile, zones_raw: str | None = None, line_config_raw: str | None = None
    ) -> dict:
        video_validator.validate_extension(file.filename)

        parsed_zones = None
        if zones_raw:
            try:
                parsed = json.loads(zones_raw)
                if isinstance(parsed, dict) and parsed:
                    parsed_zones = parsed
            except Exception as exc:
                raise ValueError(f"Invalid zones configuration JSON: {exc}") from exc

        parsed_line = None
        if line_config_raw:
            try:
                parsed_l = json.loads(line_config_raw)
                if isinstance(parsed_l, dict) and parsed_l.get("p1") and parsed_l.get("p2"):
                    parsed_line = parsed_l
            except Exception as exc:
                raise ValueError(f"Invalid lineConfig JSON: {exc}") from exc

        job_id = str(uuid.uuid4())
        ext = os.path.splitext(file.filename)[1].lower()
        stored_filename = f"{job_id}{ext}"
        stored_path = os.path.join(settings.UPLOAD_DIR, stored_filename)

        try:
            size_bytes = await self._stream_to_disk(file, stored_path)
        except ValueError:
            self._cleanup_file(stored_path)
            raise
        except Exception as exc:  # noqa: BLE001
            self._cleanup_file(stored_path)
            raise ServiceError(f"Failed to save uploaded video: {exc}", status_code=500) from exc

        try:
            video_validator.validate_content(stored_path)
            metadata = metadata_extractor.extract_metadata(stored_path)
        except ValueError as exc:
            self._cleanup_file(stored_path)
            raise ServiceError(str(exc), status_code=422) from exc

        job = job_store.create_job(
            job_id,
            originalFileName=file.filename,
            storedFileName=stored_filename,
            contentType=file.content_type,
            fileSizeMb=round(size_bytes / (1024 * 1024), 2),
            status="PROCESSING",
            stage="extracting_frames",
            metadata=metadata,
            zones=parsed_zones,
            lineConfig=parsed_line,
        )
        logger.info(f"[video_processor] job={job_id} uploaded + validated ({metadata['durationSeconds']}s)")
        return job

    async def _stream_to_disk(self, file: UploadFile, dest_path: str) -> int:
        max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
        size_bytes = 0
        with open(dest_path, "wb") as out:
            while True:
                chunk = await file.read(settings.UPLOAD_CHUNK_SIZE_BYTES)
                if not chunk:
                    break
                size_bytes += len(chunk)
                if size_bytes > max_bytes:
                    raise ValueError(
                        f"File exceeds the maximum allowed size of {settings.MAX_UPLOAD_SIZE_MB}MB"
                    )
                out.write(chunk)
        if size_bytes == 0:
            raise ValueError("Uploaded file is empty")
        return size_bytes

    @staticmethod
    def _cleanup_file(path: str) -> None:
        if os.path.exists(path):
            try:
                os.remove(path)
            except OSError as exc:
                logger.warning(f"[video_processor] failed to clean up {path}: {exc}")

    # ------------------------------------------------------------
    # Stage 2: frame extraction + YOLO/ByteTrack analysis (runs in a FastAPI BackgroundTask)
    # ------------------------------------------------------------
    def process_frames_background(self, job_id: str) -> None:
        job = job_store.get_job_or_none(job_id)
        if job is None:
            logger.error(f"[video_processor] background task found no job for {job_id}")
            return

        video_path = os.path.join(settings.UPLOAD_DIR, job["storedFileName"])
        deadline = time.monotonic() + settings.MAX_PROCESSING_SECONDS

        def on_extract_progress(extracted: int, estimated_total: int) -> None:
            pct = 5 + int(min(1.0, extracted / max(estimated_total, 1)) * 35)
            job_store.update_job(job_id, stage="extracting_frames", progress=pct)

        def on_analyze_progress(processed: int, total: int) -> None:
            pct = 40 + int(min(1.0, processed / max(total, 1)) * 55)
            job_store.update_job(job_id, stage="analyzing_frames", progress=pct)

        try:
            job_store.update_job(job_id, stage="extracting_frames", progress=5)
            frames_result = frame_extractor.extract_frames(
                video_path,
                job_id,
                progress_callback=on_extract_progress,
                deadline=deadline,
            )

            job_store.update_job(
                job_id,
                stage="analyzing_frames",
                progress=40,
                frames=frames_result,
            )

            analytics_result = video_analyzer.analyze_frames(
                job_id,
                frame_count=frames_result["framesExtracted"],
                interval_seconds=frames_result["intervalSeconds"],
                zones=job.get("zones"),
                line_config=job.get("lineConfig"),
                progress_callback=on_analyze_progress,
                deadline=deadline,
            )
            if not analytics_result.get("available"):
                logger.warning(f"[video_processor] job={job_id} analytics unavailable: {analytics_result.get('error')}")

            job_store.mark_completed(job_id, frames=frames_result, analytics=analytics_result)
            self._prune_extracted_frames(job_id)
        except ServiceError as exc:
            job_store.mark_failed(job_id, exc.message)
        except Exception as exc:  # noqa: BLE001
            logger.exception(f"[video_processor] unexpected error processing job {job_id}")
            job_store.mark_failed(job_id, f"Unexpected processing error: {exc}")

    # ------------------------------------------------------------
    # Status / results / housekeeping
    # ------------------------------------------------------------
    def get_status(self, job_id: str) -> dict:
        return job_store.get_job(job_id)

    def get_result(self, job_id: str) -> dict:
        job = job_store.get_job(job_id)
        if job["status"] not in ("PROCESSED", "FAILED"):
            raise ServiceError(
                f"Job '{job_id}' is still {job['status']} ({job['stage']}) - result not ready yet",
                status_code=409,
            )
        return job

    def list_jobs(self, limit: int = 50) -> list[dict]:
        return job_store.list_jobs(limit=limit)

    @staticmethod
    def _prune_extracted_frames(job_id: str) -> None:
        """Removes raw frame_XXXX.jpg files once analysis finishes, keeping preview.jpg."""
        frames_dir = os.path.join(settings.FRAMES_DIR, job_id)
        for fp in glob.glob(os.path.join(frames_dir, "frame_*.jpg")):
            try:
                os.remove(fp)
            except OSError:
                pass

    def get_preview_frame_path(self, job_id: str) -> str:
        job_store.get_job(job_id)  # raises 404 if unknown job
        frames_dir = os.path.join(settings.FRAMES_DIR, job_id)
        for name in ("preview.jpg", "frame_0001.jpg"):
            candidate = os.path.join(frames_dir, name)
            if os.path.exists(candidate):
                return candidate
        raise ServiceError("Preview frame is not available for this video", status_code=404)

    def delete_job(self, job_id: str) -> None:
        job_store.get_job(job_id)  # raises 404 if missing
        job_store.delete_job(job_id)


video_processor_service = VideoProcessorService()

