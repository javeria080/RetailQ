"""
RETAILQ CV Service - Video Source Abstraction
Provides one common interface (`VideoSource`) so the detection, tracking,
heatmap, and analytics pipeline can read frames identically from:
  - Uploaded / local video files (`FileVideoSource`)
  - Live IP / CCTV camera RTSP or HTTP streams (`RtspVideoSource`)
  - Local / USB webcams (`WebcamVideoSource`)

Includes credential redaction for logs/UI, automatic reconnect with
bounded backoff when a live stream drops, and configurable frame
skipping (`frame_skip`) to prevent lag on high-FPS cameras.
"""
from __future__ import annotations

import math
import os
import socket
import threading
import time
from abc import ABC, abstractmethod
from typing import Iterator, Optional
from urllib.parse import quote, urlparse, urlunparse

import cv2
import numpy as np

from app.core.exceptions import ServiceError
from app.logger import logger

ALLOWED_LIVE_SCHEMES = {"rtsp", "rtsps", "http", "https"}


def redact_stream_url(url: Optional[str]) -> str:
    """Masks embedded userinfo credentials (rtsp://user:pass@host -> rtsp://***:***@host)."""
    raw = str(url or "").strip()
    if not raw:
        return ""
    if raw.isdigit():
        return f"webcam:{raw}"
    try:
        parsed = urlparse(raw)
        if not parsed.scheme or not parsed.netloc:
            return raw
        if parsed.username is not None or parsed.password is not None:
            host_part = parsed.hostname or ""
            if parsed.port:
                host_part = f"{host_part}:{parsed.port}"
            masked = parsed._replace(netloc=f"***:***@{host_part}")
            return urlunparse(masked)
        return raw
    except Exception:  # noqa: BLE001
        return "[redacted-url]"


def build_authenticated_url(url: str, username: Optional[str] = None, password: Optional[str] = None) -> str:
    """Safely injects username/password into an RTSP/HTTP URL without altering URLs that already include them."""
    raw = str(url or "").strip()
    if not raw or (not username and not password):
        return raw
    parsed = urlparse(raw)
    if parsed.scheme.lower() not in ALLOWED_LIVE_SCHEMES:
        return raw
    if parsed.username is not None:
        return raw
    user_enc = quote(str(username or ""), safe="")
    pass_enc = quote(str(password or ""), safe="")
    host_part = parsed.hostname or ""
    if ":" in host_part and not host_part.startswith("["):
        host_part = f"[{host_part}]"
    if parsed.port:
        host_part = f"{host_part}:{parsed.port}"
    auth_prefix = f"{user_enc}:{pass_enc}@" if password else f"{user_enc}@"
    return urlunparse(parsed._replace(netloc=f"{auth_prefix}{host_part}"))


def _apply_capture_timeouts(cap, open_timeout_ms: int, read_timeout_ms: int) -> None:
    for prop_name, val in (
        ("CAP_PROP_OPEN_TIMEOUT_MSEC", open_timeout_ms),
        ("CAP_PROP_READ_TIMEOUT_MSEC", read_timeout_ms),
        ("CAP_PROP_BUFFERSIZE", 1),
    ):
        prop = getattr(cv2, prop_name, None)
        if prop is not None:
            try:
                cap.set(prop, val)
            except Exception:  # noqa: BLE001
                pass


class VideoSource(ABC):
    """Common frame-reader interface consumed by the CV analytics pipeline."""

    source_type: str = "UNKNOWN"

    def __init__(self, display_source: str):
        self.display_source = display_source
        self.frames_read = 0
        self.frames_skipped = 0
        self.reconnect_count = 0

    @abstractmethod
    def open(self) -> None:
        """Opens the underlying stream or file, raising ServiceError on failure."""

    @abstractmethod
    def read_frame(self) -> tuple[bool, Optional[np.ndarray]]:
        """Reads the next decoded frame."""

    @abstractmethod
    def grab_frame(self) -> bool:
        """Advances one frame without full pixel decoding when skipping."""

    @abstractmethod
    def get_metadata(self) -> dict:
        """Returns width, height, fps, frameCount, and sourceType."""

    @abstractmethod
    def close(self) -> None:
        """Releases any underlying capture handles."""

    def __enter__(self) -> "VideoSource":
        self.open()
        return self

    def __exit__(self, exc_type, exc_val, exc_tb) -> None:
        self.close()

    def iter_frames(
        self,
        frame_skip: int = 1,
        max_frames: Optional[int] = None,
        stop_event: Optional[threading.Event] = None,
    ) -> Iterator[tuple[int, np.ndarray]]:
        """
        Yields `(yielded_idx, frame)` reading every `frame_skip`-th frame cleanly.
        Uses `grab_frame()` for skipped frames to keep CPU usage and stream lag low.
        """
        skip_n = max(1, int(frame_skip or 1))
        raw_idx = 0
        yielded = 0

        while True:
            if stop_event is not None and stop_event.is_set():
                break
            if max_frames is not None and yielded >= max_frames:
                break

            if raw_idx % skip_n == 0:
                ok, frame = self.read_frame()
                if not ok or frame is None:
                    break
                yielded += 1
                self.frames_read += 1
                yield yielded, frame
            else:
                if not self.grab_frame():
                    break
                self.frames_skipped += 1

            raw_idx += 1


class FileVideoSource(VideoSource):
    """VideoSource backed by a local uploaded MP4/AVI/MOV file."""

    source_type = "FILE"

    def __init__(self, file_path: str):
        super().__init__(display_source=os.path.basename(file_path))
        self.file_path = file_path
        self._cap = None

    def open(self) -> None:
        if not os.path.exists(self.file_path):
            raise ServiceError("Video file not found on disk", status_code=404)
        cap = cv2.VideoCapture(self.file_path)
        if not cap or not cap.isOpened():
            if cap is not None:
                cap.release()
            raise ServiceError("Could not open video file", status_code=422)
        self._cap = cap

    def read_frame(self) -> tuple[bool, Optional[np.ndarray]]:
        if self._cap is None:
            return False, None
        return self._cap.read()

    def grab_frame(self) -> bool:
        if self._cap is None:
            return False
        return bool(self._cap.grab())

    def get_metadata(self) -> dict:
        if self._cap is None:
            return {"width": None, "height": None, "fps": None, "frameCount": None, "sourceType": self.source_type}
        fps = float(self._cap.get(cv2.CAP_PROP_FPS) or 0.0)
        return {
            "width": int(self._cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0) or None,
            "height": int(self._cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0) or None,
            "fps": round(fps, 2) if math.isfinite(fps) and fps > 0 else None,
            "frameCount": int(self._cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0) or None,
            "sourceType": self.source_type,
        }

    def close(self) -> None:
        if self._cap is not None:
            self._cap.release()
            self._cap = None


class RtspVideoSource(VideoSource):
    """
    VideoSource for RTSP/HTTP CCTV & IP cameras (e.g. rtsp://... or Android IP Webcam http://.../video).
    Supports automatic reconnect with bounded retries and masked credential logging.
    """

    def __init__(
        self,
        stream_url: str,
        username: Optional[str] = None,
        password: Optional[str] = None,
        source_type: str = "RTSP",
        reconnect_attempts: int = 3,
        reconnect_delay_seconds: float = 1.5,
        open_timeout_ms: int = 6000,
        read_timeout_ms: int = 6000,
    ):
        raw = str(stream_url or "").strip()
        parsed = urlparse(raw)
        scheme = parsed.scheme.lower()
        if scheme not in ALLOWED_LIVE_SCHEMES or not parsed.netloc:
            raise ServiceError(
                "Invalid camera stream URL. Expected rtsp://, rtsps://, http://, or https:// URL.",
                status_code=400,
            )

        self.source_type = "HTTP" if scheme in ("http", "https") else (source_type or "RTSP").upper()
        self._auth_url = build_authenticated_url(raw, username, password)
        super().__init__(display_source=redact_stream_url(self._auth_url))
        self.reconnect_attempts = max(0, int(reconnect_attempts))
        self.reconnect_delay_seconds = max(0.2, float(reconnect_delay_seconds))
        self.open_timeout_ms = open_timeout_ms
        self.read_timeout_ms = read_timeout_ms
        self._cap = None

    def _open_once(self) -> cv2.VideoCapture:
        # Fast TCP pre-check so dead/offline cameras fail in ~2.5s instead of blocking 30s in FFmpeg.
        parsed = urlparse(self._auth_url)
        host = parsed.hostname
        default_port = 554 if parsed.scheme.lower() in ("rtsp", "rtsps") else (443 if parsed.scheme.lower() == "https" else 80)
        port = parsed.port or default_port
        if host:
            try:
                with socket.create_connection((host, port), timeout=2.5):
                    pass
            except OSError as exc:
                raise ServiceError(
                    f"Camera at {self.display_source} is unreachable ({exc.strerror or exc}). Verify IP, port, and network.",
                    status_code=502,
                ) from exc

        if self.source_type in ("RTSP", "RTSPS") and "OPENCV_FFMPEG_CAPTURE_OPTIONS" not in os.environ:
            os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;tcp|stimeout;5000000"
        cap = cv2.VideoCapture(self._auth_url, cv2.CAP_FFMPEG)
        if cap is not None:
            _apply_capture_timeouts(cap, self.open_timeout_ms, self.read_timeout_ms)
        return cap

    def open(self) -> None:
        cap = self._open_once()
        if not cap or not cap.isOpened():
            if cap is not None:
                cap.release()
            raise ServiceError(
                f"Unable to connect to camera stream ({self.display_source}). Check camera power, network, URL, and credentials.",
                status_code=502,
            )
        self._cap = cap

    def _try_reconnect(self) -> bool:
        for attempt in range(1, self.reconnect_attempts + 1):
            self.reconnect_count += 1
            logger.warning(
                f"[video_source] stream {self.display_source} dropped; reconnect attempt {attempt}/{self.reconnect_attempts}"
            )
            self.close()
            time.sleep(self.reconnect_delay_seconds)
            cap = self._open_once()
            if cap and cap.isOpened():
                self._cap = cap
                return True
            if cap is not None:
                cap.release()
        return False

    def read_frame(self) -> tuple[bool, Optional[np.ndarray]]:
        if self._cap is None:
            return False, None
        ok, frame = self._cap.read()
        if ok and frame is not None:
            return True, frame
        if self._try_reconnect() and self._cap is not None:
            ok, frame = self._cap.read()
            if ok and frame is not None:
                return True, frame
        return False, None

    def grab_frame(self) -> bool:
        if self._cap is None:
            return False
        if self._cap.grab():
            return True
        if self._try_reconnect() and self._cap is not None:
            return bool(self._cap.grab())
        return False

    def get_metadata(self) -> dict:
        if self._cap is None:
            return {"width": None, "height": None, "fps": None, "frameCount": None, "sourceType": self.source_type}
        fps = float(self._cap.get(cv2.CAP_PROP_FPS) or 0.0)
        return {
            "width": int(self._cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0) or None,
            "height": int(self._cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0) or None,
            "fps": round(fps, 2) if math.isfinite(fps) and 0 < fps < 240 else None,
            "frameCount": None,
            "sourceType": self.source_type,
        }

    def close(self) -> None:
        if self._cap is not None:
            self._cap.release()
            self._cap = None


class WebcamVideoSource(VideoSource):
    """VideoSource for a locally attached USB/integrated webcam device index."""

    source_type = "WEBCAM"

    def __init__(
        self,
        device_index: int | str = 0,
        reconnect_attempts: int = 2,
        reconnect_delay_seconds: float = 0.5,
    ):
        raw = str(device_index).strip() if device_index is not None else "0"
        if raw.lower().startswith("webcam:"):
            raw = raw.split(":", 1)[1].strip()
        if not raw.isdigit():
            raise ServiceError("Webcam index must be a non-negative integer (e.g. 0)", status_code=400)
        self.device_index = int(raw)
        if self.device_index < 0 or self.device_index > 16:
            raise ServiceError("Webcam index must be between 0 and 16", status_code=400)
        super().__init__(display_source=f"webcam:{self.device_index}")
        self.reconnect_attempts = max(0, int(reconnect_attempts))
        self.reconnect_delay_seconds = max(0.1, float(reconnect_delay_seconds))
        self._cap = None

    def open(self) -> None:
        cap = cv2.VideoCapture(self.device_index)
        if not cap or not cap.isOpened():
            if cap is not None:
                cap.release()
            raise ServiceError(
                f"No webcam device detected at index {self.device_index}. Ensure a camera is connected or use Browser Webcam / Upload Video.",
                status_code=422,
            )
        self._cap = cap

    def read_frame(self) -> tuple[bool, Optional[np.ndarray]]:
        if self._cap is None:
            return False, None
        ok, frame = self._cap.read()
        if ok and frame is not None:
            return True, frame
        for _ in range(self.reconnect_attempts):
            self.reconnect_count += 1
            self.close()
            time.sleep(self.reconnect_delay_seconds)
            cap = cv2.VideoCapture(self.device_index)
            if cap and cap.isOpened():
                self._cap = cap
                ok2, frame2 = self._cap.read()
                if ok2 and frame2 is not None:
                    return True, frame2
            elif cap is not None:
                cap.release()
        return False, None

    def grab_frame(self) -> bool:
        if self._cap is None:
            return False
        return bool(self._cap.grab())

    def get_metadata(self) -> dict:
        if self._cap is None:
            return {"width": None, "height": None, "fps": None, "frameCount": None, "sourceType": self.source_type}
        fps = float(self._cap.get(cv2.CAP_PROP_FPS) or 0.0)
        return {
            "width": int(self._cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0) or None,
            "height": int(self._cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0) or None,
            "fps": round(fps, 2) if math.isfinite(fps) and 0 < fps < 240 else None,
            "frameCount": None,
            "sourceType": self.source_type,
        }

    def close(self) -> None:
        if self._cap is not None:
            self._cap.release()
            self._cap = None


def create_video_source(
    source_type: Optional[str],
    stream_url: Optional[str],
    username: Optional[str] = None,
    password: Optional[str] = None,
    reconnect_attempts: int = 3,
    reconnect_delay_seconds: float = 1.5,
) -> VideoSource:
    """Factory that constructs the matching VideoSource implementation."""
    raw = str(stream_url or "").strip()
    kind = (source_type or "").strip().upper()

    if not kind:
        if raw.isdigit() or raw.lower().startswith("webcam:"):
            kind = "WEBCAM"
        elif raw.lower().startswith(("rtsp://", "rtsps://", "http://", "https://")):
            kind = "HTTP" if raw.lower().startswith("http") else "RTSP"
        else:
            kind = "FILE"

    if kind == "WEBCAM":
        return WebcamVideoSource(raw or "0", reconnect_attempts=min(reconnect_attempts, 2))
    if kind in ("RTSP", "RTSPS", "HTTP", "LIVE", "CCTV"):
        return RtspVideoSource(
            raw,
            username=username,
            password=password,
            source_type=kind,
            reconnect_attempts=reconnect_attempts,
            reconnect_delay_seconds=reconnect_delay_seconds,
        )
    if kind == "FILE":
        return FileVideoSource(raw)

    raise ServiceError(f"Unsupported video source type '{kind}'", status_code=400)


def test_video_source(
    source_type: Optional[str],
    stream_url: Optional[str],
    username: Optional[str] = None,
    password: Optional[str] = None,
) -> dict:
    """
    Tests whether a live camera (RTSP/HTTP) or webcam is reachable and yields
    a valid decoded frame. Always fails gracefully with a structured result.
    """
    started = time.monotonic()
    redacted = redact_stream_url(stream_url)
    try:
        source = create_video_source(
            source_type=source_type,
            stream_url=stream_url,
            username=username,
            password=password,
            reconnect_attempts=0,
        )
    except ServiceError as exc:
        return {
            "ok": False,
            "reachable": False,
            "sourceType": (source_type or "RTSP").upper(),
            "redactedUrl": redacted,
            "message": exc.message,
            "metadata": None,
            "latencyMs": int((time.monotonic() - started) * 1000),
        }

    try:
        with source:
            ok, frame = source.read_frame()
            meta = source.get_metadata()
            if not ok or frame is None:
                return {
                    "ok": False,
                    "reachable": False,
                    "sourceType": source.source_type,
                    "redactedUrl": source.display_source,
                    "message": f"Connected to {source.display_source}, but no video frames could be decoded.",
                    "metadata": meta,
                    "latencyMs": int((time.monotonic() - started) * 1000),
                }
            h, w = frame.shape[:2]
            meta["width"] = meta.get("width") or w
            meta["height"] = meta.get("height") or h
            return {
                "ok": True,
                "reachable": True,
                "sourceType": source.source_type,
                "redactedUrl": source.display_source,
                "message": f"Connected successfully ({w}x{h}" + (f" @ {meta['fps']} FPS)" if meta.get("fps") else ")"),
                "metadata": meta,
                "latencyMs": int((time.monotonic() - started) * 1000),
            }
    except ServiceError as exc:
        return {
            "ok": False,
            "reachable": False,
            "sourceType": source.source_type,
            "redactedUrl": source.display_source,
            "message": exc.message,
            "metadata": None,
            "latencyMs": int((time.monotonic() - started) * 1000),
        }
    except Exception as exc:  # noqa: BLE001
        logger.warning(f"[video_source] connection test error for {source.display_source}: {exc}")
        return {
            "ok": False,
            "reachable": False,
            "sourceType": source.source_type,
            "redactedUrl": source.display_source,
            "message": f"Connection test failed for {source.display_source}",
            "metadata": None,
            "latencyMs": int((time.monotonic() - started) * 1000),
        }
