"""
RETAILQ CV Service - Bounded Optional Live RTSP / Webcam Worker
Disabled by default (settings.ENABLE_LIVE_STREAM = False). When enabled by
configuration, captures up to `LIVE_STREAM_MAX_FRAMES` from an RTSP URL or
local camera index on a daemon thread and tracks live person counts cleanly.
"""
from __future__ import annotations

import threading
import time
from typing import Optional

import cv2

from app.config import settings
from app.core.exceptions import ServiceError
from app.logger import logger
from app.services import yolo_detector

_stream_lock = threading.Lock()
_stop_event = threading.Event()
_worker_thread: Optional[threading.Thread] = None
_state = {
    "running": False,
    "source": None,
    "framesProcessed": 0,
    "latestPersonCount": 0,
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


def _stream_loop(source: str, max_frames: int) -> None:
    src: int | str = int(source) if source.isdigit() else source
    cap = None
    try:
        cap = cv2.VideoCapture(src)
        if not cap or not cap.isOpened():
            raise RuntimeError(f"Could not open video stream '{source}'")

        model = yolo_detector.get_model()
        interval = max(0.2, float(settings.FRAME_EXTRACTION_INTERVAL_SECONDS))
        processed = 0

        while not _stop_event.is_set() and processed < max_frames:
            ok, frame = cap.read()
            if not ok or frame is None:
                time.sleep(0.25)
                continue

            count = 0
            if model is not None:
                res = model.predict(frame, classes=[0], conf=settings.YOLO_CONF, verbose=False)
                if res and res[0].boxes is not None:
                    count = len(res[0].boxes)

            processed += 1
            with _stream_lock:
                _state["framesProcessed"] = processed
                _state["latestPersonCount"] = count

            _stop_event.wait(interval)
    except Exception as exc:  # noqa: BLE001
        logger.warning(f"[live_stream] stream worker stopped due to error: {exc}")
        with _stream_lock:
            _state["lastError"] = str(exc)
    finally:
        if cap is not None:
            cap.release()
        with _stream_lock:
            _state["running"] = False
            _state["stoppedAt"] = time.time()


def start_stream(source: Optional[str] = None, max_frames: Optional[int] = None) -> dict:
    global _worker_thread
    if not settings.ENABLE_LIVE_STREAM:
        raise ServiceError(
            "Live RTSP/webcam worker is disabled (set ENABLE_LIVE_STREAM=true to enable)",
            status_code=403,
        )

    resolved_source = (source or settings.LIVE_STREAM_SOURCE or "").strip()
    if not resolved_source:
        raise ServiceError("A stream source (RTSP URL or camera index) is required", status_code=400)

    limit = max(1, min(int(max_frames or settings.LIVE_STREAM_MAX_FRAMES), 5000))
    with _stream_lock:
        if _state["running"]:
            return {"enabled": True, **_state}
        _stop_event.clear()
        _state.update(
            {
                "running": True,
                "source": resolved_source,
                "framesProcessed": 0,
                "latestPersonCount": 0,
                "lastError": None,
                "startedAt": time.time(),
                "stoppedAt": None,
            }
        )
        _worker_thread = threading.Thread(
            target=_stream_loop,
            args=(resolved_source, limit),
            daemon=True,
            name="retailq-live-stream",
        )
        _worker_thread.start()
        return {"enabled": True, **_state}


def stop_stream() -> dict:
    _stop_event.set()
    if _worker_thread and _worker_thread.is_alive():
        _worker_thread.join(timeout=2.0)
    return get_stream_status()
