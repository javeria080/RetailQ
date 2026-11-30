"""
RETAILQ CV Service - Video Validation
Three layers of validation, cheapest-first so bad uploads fail fast:
  1. Extension whitelist (.mp4/.avi/.mov) - instant, no I/O.
  2. Size limit - enforced WHILE streaming the upload to disk (see
     video_processor.save_upload), not after, so an oversized file
     never fully lands on disk.
  3. Content decodability - after the file is on disk, OpenCV must be
     able to open it and read at least one real frame. This catches
     renamed non-video files, corrupted uploads, and empty files that
     the extension/size checks can't.
"""
import os

import cv2

from app.config import settings


def validate_extension(filename: str) -> None:
    ext = os.path.splitext(filename or "")[1].lower()
    if not ext:
        raise ValueError("Uploaded file has no extension - cannot determine its video format")
    if ext not in settings.allowed_extensions_list:
        allowed = ", ".join(settings.allowed_extensions_list)
        raise ValueError(f"Unsupported video format '{ext}'. Allowed formats: {allowed}")


def validate_size_bytes(size_bytes: int) -> None:
    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if size_bytes <= 0:
        raise ValueError("Uploaded file is empty")
    if size_bytes > max_bytes:
        size_mb = size_bytes / (1024 * 1024)
        raise ValueError(f"File too large ({size_mb:.2f}MB). Maximum allowed is {settings.MAX_UPLOAD_SIZE_MB}MB")


def validate_content(path: str) -> None:
    """Confirms OpenCV can actually open and decode the file. Raises
    ValueError with a clear reason on any failure; always releases the
    capture handle even on early failure."""
    if not os.path.exists(path) or os.path.getsize(path) == 0:
        raise ValueError("Uploaded video file is missing or empty on disk")

    capture = cv2.VideoCapture(path)
    try:
        if not capture.isOpened():
            raise ValueError(
                "The uploaded file could not be opened as a video. It may be corrupted, "
                "encoded with an unsupported codec, or not actually a video file."
            )

        frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
        fps = capture.get(cv2.CAP_PROP_FPS)
        ok, _frame = capture.read()

        if not ok:
            raise ValueError("The uploaded video could not be decoded - no readable frames were found")
        if frame_count <= 0 or fps <= 0:
            raise ValueError("The uploaded video is missing valid frame count / frame rate metadata")

        duration_seconds = frame_count / fps
        if duration_seconds < settings.MIN_DURATION_SECONDS:
            raise ValueError(
                f"Video is too short ({duration_seconds:.2f}s). Minimum duration is "
                f"{settings.MIN_DURATION_SECONDS}s"
            )
    finally:
        capture.release()
