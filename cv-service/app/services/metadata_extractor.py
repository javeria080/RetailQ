"""
RETAILQ CV Service - Video Metadata Extraction
Reads container-level metadata with OpenCV: duration, fps, frame
count, resolution, and codec (best-effort - not every container
exposes a readable FourCC).
"""
import cv2

from app.core.exceptions import ServiceError


def extract_metadata(path: str) -> dict:
    capture = cv2.VideoCapture(path)
    try:
        if not capture.isOpened():
            raise ServiceError("Could not open video to extract metadata", status_code=422)

        fps = float(capture.get(cv2.CAP_PROP_FPS)) or 0.0
        frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT))
        width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH))
        height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT))
        duration_seconds = round(frame_count / fps, 2) if fps > 0 else 0.0
        codec = _decode_fourcc(capture.get(cv2.CAP_PROP_FOURCC))

        return {
            "durationSeconds": duration_seconds,
            "fps": round(fps, 2),
            "frameCount": frame_count,
            "width": width,
            "height": height,
            "codec": codec,
        }
    finally:
        capture.release()


def _decode_fourcc(fourcc_float: float) -> str | None:
    try:
        fourcc_int = int(fourcc_float)
        chars = [chr((fourcc_int >> (8 * i)) & 0xFF) for i in range(4)]
        codec = "".join(chars).strip()
        return codec if codec.isprintable() and codec else None
    except (ValueError, OverflowError):
        return None
