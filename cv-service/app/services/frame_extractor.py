"""
RETAILQ CV Service - Frame Extraction
Pulls one frame every `interval_seconds` of video (not every Nth
frame - sampling by time is robust to variable frame rates) and saves
each as a JPEG under settings.FRAMES_DIR/<job_id>/. Capped at
`max_frames` so a very long video can't fill the disk or run forever.
Uses capture.grab() to skip intermediate frames without full pixel
decoding, resizes large frames down to ANALYSIS_MAX_WIDTH, and enforces
time/failure bounds so corrupted streams cannot loop indefinitely.
"""
import math
import os
import time
from typing import Callable, Optional

import cv2

from app.config import settings
from app.core.exceptions import ServiceError
from app.logger import logger

MAX_CONSECUTIVE_FAILURES = 30


def _resize_if_needed(frame, max_width: int):
    if max_width <= 0:
        return frame
    height, width = frame.shape[:2]
    if width <= max_width:
        return frame
    scale = max_width / float(width)
    new_height = max(int(round(height * scale)), 1)
    return cv2.resize(frame, (max_width, new_height), interpolation=cv2.INTER_AREA)


def extract_frames(
    video_path: str,
    job_id: str,
    interval_seconds: float | None = None,
    max_frames: int | None = None,
    progress_callback: Optional[Callable[[int, int], None]] = None,
    deadline: Optional[float] = None,
) -> dict:
    interval_seconds = interval_seconds or settings.FRAME_EXTRACTION_INTERVAL_SECONDS
    max_frames = max_frames or settings.MAX_FRAMES_PER_VIDEO
    max_width = settings.ANALYSIS_MAX_WIDTH

    output_dir = os.path.join(settings.FRAMES_DIR, job_id)
    os.makedirs(output_dir, exist_ok=True)

    capture = cv2.VideoCapture(video_path)
    try:
        if not capture.isOpened():
            raise ServiceError("Could not open video for frame extraction", status_code=422)

        fps = float(capture.get(cv2.CAP_PROP_FPS) or 0.0)
        if not math.isfinite(fps) or fps <= 0:
            raise ServiceError("Video has no usable frame rate - cannot extract frames", status_code=422)

        total_frames = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
        frame_interval = max(int(round(fps * interval_seconds)), 1)
        estimated_total = min(max_frames, max(1, (total_frames + frame_interval - 1) // frame_interval)) if total_frames > 0 else max_frames

        extracted = 0
        frame_index = 0
        consecutive_failures = 0

        while extracted < max_frames:
            if deadline is not None and time.monotonic() > deadline:
                raise ServiceError(
                    f"Frame extraction exceeded maximum processing time ({settings.MAX_PROCESSING_SECONDS}s)",
                    status_code=504,
                )

            if frame_index % frame_interval == 0:
                ok, frame = capture.read()
                if not ok or frame is None:
                    consecutive_failures += 1
                    if consecutive_failures >= MAX_CONSECUTIVE_FAILURES or total_frames <= 0 or frame_index >= total_frames:
                        break
                    frame_index += 1
                    continue

                consecutive_failures = 0
                resized = _resize_if_needed(frame, max_width)
                frame_filename = f"frame_{extracted + 1:04d}.jpg"
                frame_path = os.path.join(output_dir, frame_filename)
                if not cv2.imwrite(frame_path, resized, [cv2.IMWRITE_JPEG_QUALITY, 85]):
                    logger.warning(f"[frame_extractor] failed to write {frame_path}, skipping")
                else:
                    extracted += 1
                    if progress_callback and (extracted % 5 == 0 or extracted == estimated_total):
                        progress_callback(extracted, estimated_total)
            else:
                # Skip decoding intermediate frames for faster extraction
                grabbed = capture.grab()
                if not grabbed:
                    consecutive_failures += 1
                    if consecutive_failures >= MAX_CONSECUTIVE_FAILURES or total_frames <= 0 or frame_index >= total_frames:
                        break
                else:
                    consecutive_failures = 0

            frame_index += 1

        if extracted == 0:
            raise ServiceError(
                "No readable frames could be extracted from the video (it may be corrupted or use an unsupported codec)",
                status_code=422,
            )

        logger.info(f"[frame_extractor] job={job_id} extracted {extracted} frames to {output_dir}")
        return {
            "framesExtracted": extracted,
            "intervalSeconds": interval_seconds,
            "directory": output_dir,
        }
    finally:
        capture.release()
