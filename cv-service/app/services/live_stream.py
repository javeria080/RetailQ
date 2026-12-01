"""
RETAILQ CV Service - Live Camera (RTSP/HTTP) & Webcam Worker
Uses the unified `VideoSource` abstraction (app/services/video_source.py) and
the exact same `FrameAnalysisSession` pipeline (app/services/video_analyzer.py)
used for uploaded videos:
  - Person detection + ByteTrack only (no face recognition)
  - Automatic reconnect on dropped streams
  - Configurable frame skipping (`frameSkip`, process every Nth frame)
  - Start / Stop controls & graceful failure when no camera is connected
  - Privacy-first: does NOT store raw video from live streams unless `storeRawVideo=True`
"""
from __future__ import annotations

import base64
import os
import threading
import time
import uuid
from typing import Optional

import cv2
import numpy as np

from app.config import settings
from app.core.exceptions import ServiceError
from app.logger import logger
from app.services import job_store, video_analyzer
from app.services.video_source import create_video_source, redact_stream_url, test_video_source

_stream_lock = threading.Lock()
_stop_event = threading.Event()
_worker_thread: Optional[threading.Thread] = None
_state = {
    "running": False,
    "jobId": None,
    "sourceType": None,
    "source": None,
    "frameSkip": 5,
    "framesProcessed": 0,
    "framesSkipped": 0,
    "reconnectCount": 0,
    "latestPersonCount": 0,
    "totalVisitors": 0,
    "inCount": 0,
    "outCount": 0,
    "trafficLevel": "LOW",
    "mostActiveZone": None,
    "storeRawVideo": False,
    "lastError": None,
    "startedAt": None,
    "stoppedAt": None,
}


def get_stream_status() -> dict:
    with _stream_lock:
        return {
            "enabled": bool(settings.ENABLE_LIVE_STREAM),
            **_state,
        }


def test_stream_connection(
    source_type: Optional[str],
    stream_url: Optional[str],
    username: Optional[str] = None,
    password: Optional[str] = None,
) -> dict:
    return test_video_source(
        source_type=source_type,
        stream_url=stream_url,
        username=username,
        password=password,
    )


def _stream_loop(
    job_id: str,
    source_type: Optional[str],
    stream_url: str,
    username: Optional[str],
    password: Optional[str],
    frame_skip: int,
    max_frames: int,
    zones: Optional[dict],
    line_config: Optional[dict],
    store_raw_video: bool,
) -> None:
    video_src = None
    raw_writer = None
    interval_seconds = max(0.2, float(settings.FRAME_EXTRACTION_INTERVAL_SECONDS))
    session = video_analyzer.FrameAnalysisSession(
        job_id=job_id,
        interval_seconds=interval_seconds,
        zones=zones,
        line_config=line_config,
    )

    try:
        video_src = create_video_source(
            source_type=source_type,
            stream_url=stream_url,
            username=username,
            password=password,
            reconnect_attempts=settings.LIVE_STREAM_RECONNECT_ATTEMPTS,
            reconnect_delay_seconds=settings.LIVE_STREAM_RECONNECT_DELAY_SECONDS,
        )
        video_src.open()
        meta = video_src.get_metadata()

        job_store.update_job(
            job_id,
            stage="analyzing_live_stream",
            progress=10,
            metadata={
                "width": meta.get("width"),
                "height": meta.get("height"),
                "fps": meta.get("fps"),
                "durationSeconds": None,
                "frameCount": None,
            },
        )

        frames_dir = os.path.join(settings.FRAMES_DIR, job_id)
        os.makedirs(frames_dir, exist_ok=True)
        preview_path = os.path.join(frames_dir, "preview.jpg")

        for idx, frame in video_src.iter_frames(frame_skip=frame_skip, max_frames=max_frames, stop_event=_stop_event):
            if store_raw_video and raw_writer is None and frame is not None:
                h, w = frame.shape[:2]
                raw_path = os.path.join(settings.UPLOAD_DIR, f"{job_id}.mp4")
                fourcc = cv2.VideoWriter_fourcc(*"mp4v")
                raw_writer = cv2.VideoWriter(raw_path, fourcc, max(1.0, float(meta.get("fps") or 5.0)), (w, h))

            if store_raw_video and raw_writer is not None and frame is not None:
                raw_writer.write(frame)

            session.process_frame(idx, frame)
            snap = session.get_live_snapshot()
            pct = min(95, 10 + int((idx / max(max_frames, 1)) * 85))

            with _stream_lock:
                _state["framesProcessed"] = snap["processedFrames"]
                _state["framesSkipped"] = video_src.frames_skipped
                _state["reconnectCount"] = video_src.reconnect_count
                _state["latestPersonCount"] = snap["latestPersonCount"]
                _state["totalVisitors"] = snap["totalVisitors"]
                _state["inCount"] = snap["inCount"]
                _state["outCount"] = snap["outCount"]
                _state["trafficLevel"] = snap["trafficLevel"]
                _state["mostActiveZone"] = snap["mostActiveZone"]

            if idx % 3 == 0:
                job_store.update_job(job_id, stage="analyzing_live_stream", progress=pct)

        if session.processed_frames == 0:
            raise ServiceError(
                f"No readable frames received from {video_src.display_source}. Stream may be offline or unsupported.",
                status_code=502,
            )

        analytics = session.finalize(
            total_sample_slots=session.processed_frames,
            preview_out_path=preview_path,
        )
        duration_est = round(session.processed_frames * interval_seconds, 1)
        job_store.update_job(
            job_id,
            metadata={
                "width": meta.get("width"),
                "height": meta.get("height"),
                "fps": meta.get("fps"),
                "durationSeconds": duration_est,
                "frameCount": session.processed_frames,
            },
        )
        job_store.mark_completed(
            job_id,
            frames={"framesExtracted": session.processed_frames, "intervalSeconds": interval_seconds},
            analytics=analytics,
        )
    except ServiceError as exc:
        logger.warning(f"[live_stream] job={job_id} stopped with service error: {exc.message}")
        with _stream_lock:
            _state["lastError"] = exc.message
        job_store.mark_failed(job_id, exc.message)
    except Exception as exc:  # noqa: BLE001
        msg = f"Live stream error: {exc}"
        logger.warning(f"[live_stream] job={job_id} unexpected error: {msg}")
        with _stream_lock:
            _state["lastError"] = msg
        job_store.mark_failed(job_id, msg)
    finally:
        if raw_writer is not None:
            raw_writer.release()
        if video_src is not None:
            video_src.close()
        with _stream_lock:
            _state["running"] = False
            _state["stoppedAt"] = time.time()


def start_stream(
    source: Optional[str] = None,
    source_type: Optional[str] = None,
    username: Optional[str] = None,
    password: Optional[str] = None,
    frame_skip: Optional[int] = None,
    max_frames: Optional[int] = None,
    zones: Optional[dict] = None,
    line_config: Optional[dict] = None,
    store_raw_video: bool = False,
) -> dict:
    global _worker_thread
    if not settings.ENABLE_LIVE_STREAM:
        raise ServiceError(
            "Live RTSP/webcam worker is disabled (set ENABLE_LIVE_STREAM=true to enable)",
            status_code=403,
        )

    resolved_source = (source or settings.LIVE_STREAM_SOURCE or "").strip()
    resolved_type = (source_type or ("WEBCAM" if resolved_source.isdigit() else "RTSP")).upper()
    if not resolved_source and resolved_type != "WEBCAM":
        raise ServiceError("A stream source (RTSP/HTTP URL or webcam index) is required", status_code=400)
    if not resolved_source and resolved_type == "WEBCAM":
        resolved_source = "0"

    skip_n = max(1, min(int(frame_skip or settings.LIVE_STREAM_DEFAULT_FRAME_SKIP), 60))
    limit = max(1, min(int(max_frames or settings.LIVE_STREAM_MAX_FRAMES), 5000))
    redacted = redact_stream_url(resolved_source)

    with _stream_lock:
        if _state["running"]:
            return {"enabled": True, **_state}

        # Validate source configuration eagerly so invalid URLs fail immediately with 400.
        test_src = create_video_source(
            source_type=resolved_type,
            stream_url=resolved_source,
            username=username,
            password=password,
        )
        redacted = test_src.display_source
        resolved_type = test_src.source_type

        job_id = str(uuid.uuid4())
        job_store.create_job(
            job_id,
            originalFileName=f"live-{resolved_type.lower()}-{job_id[:8]}",
            storedFileName=None,
            contentType="video/live-stream",
            fileSizeMb=0.0,
            status="PROCESSING",
            stage="connecting_stream",
            metadata={"sourceType": resolved_type, "redactedUrl": redacted},
            zones=zones,
            lineConfig=line_config,
        )

        _stop_event.clear()
        _state.update(
            {
                "running": True,
                "jobId": job_id,
                "sourceType": resolved_type,
                "source": redacted,
                "frameSkip": skip_n,
                "framesProcessed": 0,
                "framesSkipped": 0,
                "reconnectCount": 0,
                "latestPersonCount": 0,
                "totalVisitors": 0,
                "inCount": 0,
                "outCount": 0,
                "trafficLevel": "LOW",
                "mostActiveZone": None,
                "storeRawVideo": bool(store_raw_video),
                "lastError": None,
                "startedAt": time.time(),
                "stoppedAt": None,
            }
        )
        _worker_thread = threading.Thread(
            target=_stream_loop,
            args=(
                job_id,
                resolved_type,
                resolved_source,
                username,
                password,
                skip_n,
                limit,
                zones,
                line_config,
                bool(store_raw_video),
            ),
            daemon=True,
            name="retailq-live-stream",
        )
        _worker_thread.start()
        return {"enabled": True, **_state}


def stop_stream() -> dict:
    _stop_event.set()
    if _worker_thread and _worker_thread.is_alive():
        _worker_thread.join(timeout=6.0)
    return get_stream_status()


def analyze_browser_frames(
    frames_b64: list[str],
    interval_seconds: float = 1.0,
    zones: Optional[dict] = None,
    line_config: Optional[dict] = None,
) -> dict:
    """
    Analyzes JPEG/PNG frames captured from a browser webcam using the shared
    FrameAnalysisSession. Stores NO raw video (privacy by default).
    """
    if not frames_b64:
        raise ServiceError("At least one frame is required for webcam analysis", status_code=400)
    if len(frames_b64) > 60:
        raise ServiceError("Maximum 60 frames per webcam capture batch", status_code=400)

    decoded_frames = []
    for raw in frames_b64:
        payload = raw.split(",", 1)[1] if "," in raw else raw
        try:
            buf = base64.b64decode(payload, validate=True)
            arr = np.frombuffer(buf, dtype=np.uint8)
            img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
            if img is not None:
                decoded_frames.append(img)
        except Exception:  # noqa: BLE001
            continue

    if not decoded_frames:
        raise ServiceError("Could not decode any valid webcam frames", status_code=422)

    job_id = str(uuid.uuid4())
    h, w = decoded_frames[0].shape[:2]
    interval = max(0.2, float(interval_seconds or 1.0))
    duration_sec = round(len(decoded_frames) * interval, 1)

    job_store.create_job(
        job_id,
        originalFileName=f"webcam-capture-{job_id[:8]}",
        storedFileName=None,
        contentType="image/jpeg-sequence",
        fileSizeMb=0.0,
        status="PROCESSING",
        stage="analyzing_frames",
        metadata={
            "width": w,
            "height": h,
            "fps": round(1.0 / interval, 2),
            "durationSeconds": duration_sec,
            "frameCount": len(decoded_frames),
        },
        zones=zones,
        lineConfig=line_config,
    )

    analytics = video_analyzer.analyze_frame_list(
        decoded_frames,
        job_id=job_id,
        interval_seconds=interval,
        zones=zones,
        line_config=line_config,
    )
    return job_store.mark_completed(
        job_id,
        frames={"framesExtracted": len(decoded_frames), "intervalSeconds": interval},
        analytics=analytics,
    )
