"""
RETAILQ CV Service - Video Analyzer
Runs YOLOv8 person tracking over the frames extracted by
frame_extractor.py and turns the raw per-frame detections into the
retail-facing analytics RETAILQ needs: visitor count, dwell time,
store-zone traffic, a heatmap, peak traffic period, movement paths,
and (if a "Checkout" zone is configured) a simple queue estimate.

Ported from the person-tracking + point-in-polygon zone pattern
originally prototyped in RetailMind-AI's core/customer_tracker.py,
rewritten to run over an already-extracted, on-disk frame sequence
(matching this service's storage-based pipeline) instead of a live
camera stream, and simplified down to what this FYP actually needs.

IMPORTANT - what this can and can't honestly claim:
  - Detection is PERSON-ONLY (COCO class 0, Ultralytics YOLOv8). No
    face detection, no face recognition, no re-identification model.
    This NEVER identifies who a person is - it only ever produces an
    anonymous tracker id per person per visit.
  - "Visitor count" = number of distinct tracker ids seen across the
    sampled frames. Frames are sampled every
    FRAME_EXTRACTION_INTERVAL_SECONDS (not every frame), and there is
    no re-identification across a long gap/occlusion, so the same
    real person can occasionally be counted as two tracks if they
    leave and re-enter view. Every result this module returns is
    marked `"isEstimate": true` for exactly this reason - never
    presented as an exact headcount.
  - Zones are configurable rectangles in NORMALIZED (0-1) frame
    coordinates, so the same zone config works regardless of the
    source video's resolution.
  - Demographic attributes are NOT estimated anywhere in this module.
"""
import os
import sys
import threading
import time
import types
from collections import defaultdict
from types import SimpleNamespace
from typing import Callable, Optional

import cv2
import numpy as np

from app.config import settings
from app.core.exceptions import ServiceError
from app.logger import logger
from app.services import yolo_detector

_predict_lock = threading.Lock()

HEATMAP_GRID_COLS = 12
HEATMAP_GRID_ROWS = 8

# Default store layout used when a video doesn't specify its own
# zones: three equal vertical bands. A real deployment would replace
# this with the store's actual floor-plan zones (same shape: a dict of
# zone name -> polygon points, each point normalized to [0, 1]).
DEFAULT_ZONES = {
    "Entrance": [[0.0, 0.0], [0.34, 0.0], [0.34, 1.0], [0.0, 1.0]],
    "Aisles": [[0.34, 0.0], [0.66, 0.0], [0.66, 1.0], [0.34, 1.0]],
    "Checkout": [[0.66, 0.0], [1.0, 0.0], [1.0, 1.0], [0.66, 1.0]],
}

DEFAULT_LINE_CONFIG = {
    "p1": [0.34, 0.05],
    "p2": [0.34, 0.95],
    "inDirection": "positive",
}

_reid_lock = threading.Lock()


def _count_line_crossings(track_frames: dict, line_config: Optional[dict]) -> tuple[int, int]:
    """Counts directional entry/exit line crossings across tracked centroid paths."""
    cfg = line_config or DEFAULT_LINE_CONFIG
    p1 = cfg.get("p1") or [0.34, 0.05]
    p2 = cfg.get("p2") or [0.34, 0.95]
    x1, y1 = float(p1[0]), float(p1[1])
    x2, y2 = float(p2[0]), float(p2[1])
    dx, dy = x2 - x1, y2 - y1
    if abs(dx) < 1e-6 and abs(dy) < 1e-6:
        return 0, 0

    in_positive = (cfg.get("inDirection") or "positive") != "negative"
    in_count = 0
    out_count = 0
    deadband = 0.015

    for _track_id, points in track_frames.items():
        if len(points) < 2:
            continue
        sorted_pts = sorted(points, key=lambda p: p[0])
        prev_side = None
        for _fi, px, py in sorted_pts:
            cross = dx * (py - y1) - dy * (px - x1)
            if abs(cross) <= deadband:
                continue
            side = 1 if cross > 0 else -1
            if prev_side is not None and side != prev_side:
                moved_positive = prev_side < 0 and side > 0
                if moved_positive == in_positive:
                    in_count += 1
                else:
                    out_count += 1
            prev_side = side

    return in_count, out_count


def _hsv_torso_histogram(frame, x1: int, y1: int, x2: int, y2: int) -> Optional[list[float]]:
    """Extracts a coarse anonymous 24-bin HxS histogram from the central torso region."""
    h_img, w_img = frame.shape[:2]
    bx1 = max(0, min(int(x1), w_img - 1))
    bx2 = max(bx1 + 1, min(int(x2), w_img))
    by1 = max(0, min(int(y1), h_img - 1))
    by2 = max(by1 + 1, min(int(y2), h_img))
    # Focus on central torso band (avoids head/feet background bleed)
    ty1 = by1 + int((by2 - by1) * 0.2)
    ty2 = by1 + int((by2 - by1) * 0.72)
    tx1 = bx1 + int((bx2 - bx1) * 0.15)
    tx2 = bx2 - int((bx2 - bx1) * 0.15)
    if ty2 <= ty1 or tx2 <= tx1:
        return None
    crop = frame[ty1:ty2, tx1:tx2]
    if crop.size == 0:
        return None
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    hist = cv2.calcHist([hsv], [0, 1], None, [6, 4], [0, 180, 0, 256]).flatten().astype(np.float64)
    norm = float(np.linalg.norm(hist))
    if norm <= 1e-9:
        return None
    return [round(float(v / norm), 5) for v in hist]


def _cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    a = np.asarray(vec_a, dtype=np.float64)
    b = np.asarray(vec_b, dtype=np.float64)
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom <= 1e-9:
        return 0.0
    return float(np.dot(a, b) / denom)


def _match_and_update_reid_gallery(
    track_histograms: dict,
    job_id: str,
    total_visitors: int,
    gallery_path: Optional[str] = None,
    threshold: Optional[float] = None,
) -> tuple[int, int]:
    """Cross-clip anonymous appearance estimate comparing torso color histograms."""
    import json

    if total_visitors <= 0 or not track_histograms:
        return 0, max(0, total_visitors)

    path = gallery_path or os.path.join(settings.STORAGE_ROOT, "reid_gallery.json")
    thresh = threshold if threshold is not None else settings.REID_SIMILARITY_THRESHOLD

    with _reid_lock:
        entries = []
        if os.path.exists(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    loaded = json.load(f)
                    if isinstance(loaded, list):
                        entries = loaded
            except Exception:  # noqa: BLE001
                entries = []

        prior_vectors = [e["hist"] for e in entries if e.get("jobId") != job_id and e.get("hist")]
        returning = 0
        for _tid, hist in track_histograms.items():
            if not hist:
                continue
            best_sim = max((_cosine_similarity(hist, pv) for pv in prior_vectors), default=0.0)
            if best_sim >= thresh:
                returning += 1

        returning = min(returning, total_visitors)
        new_count = max(0, total_visitors - returning)

        updated_entries = [e for e in entries if e.get("jobId") != job_id]
        now_ts = time.time()
        for tid, hist in track_histograms.items():
            if hist:
                updated_entries.append({"jobId": job_id, "trackId": str(tid), "hist": hist, "ts": now_ts})
        updated_entries = updated_entries[-250:]

        try:
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8") as f:
                json.dump(updated_entries, f)
        except Exception as exc:  # noqa: BLE001
            logger.warning(f"[video_analyzer] could not persist reid gallery: {exc}")

        return returning, new_count

def _get_model():
    """Returns the process-wide YOLO model. The weights are loaded by
    yolo_detector.py (the single owner of the model instance) so the
    startup preload, the /yolo/status check and this analyzer all share
    one copy in memory instead of each loading their own. That loader is
    thread-safe and bounded by MODEL_LOAD_TIMEOUT_SECONDS, so a stuck
    network download fails cleanly (analytics unavailable, frames kept)
    instead of leaving a video on "Processing" forever."""
    return yolo_detector.get_model()


def _point_in_polygon(x: float, y: float, polygon: list) -> bool:
    """Standard ray-casting point-in-polygon test over normalized coords."""
    x = min(max(float(x), 0.0), 0.999999)
    y = min(max(float(y), 0.0), 0.999999)
    inside = False
    n = len(polygon)
    j = n - 1
    for i in range(n):
        xi, yi = polygon[i]
        xj, yj = polygon[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def _zone_for_point(x: float, y: float, zones: dict) -> Optional[str]:
    for name, polygon in zones.items():
        if _point_in_polygon(x, y, polygon):
            return name
    return None


def _traffic_level(avg_concurrent: float) -> str:
    """Configurable crowding thresholds from settings (TRAFFIC_LOW_MAX / TRAFFIC_MEDIUM_MAX)."""
    if avg_concurrent < settings.TRAFFIC_LOW_MAX:
        return "LOW"
    if avg_concurrent < settings.TRAFFIC_MEDIUM_MAX:
        return "MEDIUM"
    return "HIGH"


def _compute_zone_avg_dwells(track_frames: dict, zones: dict, interval_seconds: float) -> dict:
    """Computes average contiguous stay duration (seconds) per zone across all tracks."""
    dwells_by_zone = defaultdict(list)
    for _track_id, points in track_frames.items():
        if not points:
            continue
        sorted_pts = sorted(points, key=lambda p: p[0])
        per_track_zone = defaultdict(float)
        cur_zone = None
        seg_start_idx = None
        prev_idx = None

        for frame_idx, px, py in sorted_pts:
            z = _zone_for_point(px, py, zones)
            if z == cur_zone and prev_idx is not None and (frame_idx - prev_idx) <= 2:
                prev_idx = frame_idx
            else:
                if cur_zone and seg_start_idx is not None and prev_idx is not None:
                    per_track_zone[cur_zone] += max((prev_idx - seg_start_idx) * interval_seconds, 0.0)
                cur_zone = z
                seg_start_idx = frame_idx
                prev_idx = frame_idx

        if cur_zone and seg_start_idx is not None and prev_idx is not None:
            per_track_zone[cur_zone] += max((prev_idx - seg_start_idx) * interval_seconds, 0.0)

        for z_name, total_sec in per_track_zone.items():
            dwells_by_zone[z_name].append(total_sec)

    return {
        name: round(sum(dwells_by_zone[name]) / len(dwells_by_zone[name]), 1)
        if dwells_by_zone[name]
        else 0.0
        for name in zones
    }


def _format_video_time(seconds: float) -> str:
    minutes = int(seconds // 60)
    secs = int(seconds % 60)
    return f"{minutes:02d}:{secs:02d}"


def _ensure_lap_shim() -> None:
    """Provides a SciPy-backed `lap.lapjv` fallback when `lap`/`lapx` is not
    installed, preventing Ultralytics ByteTrack from attempting an online pip
    AutoUpdate or crashing in offline environments."""
    try:
        import lap  # noqa: F401
        return
    except ImportError:
        pass

    from scipy.optimize import linear_sum_assignment

    def lapjv(cost_matrix, extend_cost=False, cost_limit=np.inf, return_cost=True):
        cost = np.asarray(cost_matrix, dtype=np.float64)
        n_rows, n_cols = cost.shape
        x = np.full(n_rows, -1, dtype=np.int32)
        y = np.full(n_cols, -1, dtype=np.int32)
        if n_rows == 0 or n_cols == 0:
            return (0.0, x, y) if return_cost else (x, y)

        capped = np.where(np.isfinite(cost), cost, 1e9)
        row_ind, col_ind = linear_sum_assignment(capped)
        total = 0.0
        limit = cost_limit if extend_cost else np.inf
        for r, c in zip(row_ind, col_ind):
            val = cost[r, c]
            if np.isfinite(val) and val <= limit:
                x[r] = c
                y[c] = r
                total += float(val)
        return (total, x, y) if return_cost else (x, y)

    shim = types.ModuleType("lap")
    shim.__version__ = "0.5.0-scipy"
    shim.lapjv = lapjv
    sys.modules["lap"] = shim


def _create_bytetracker(interval_seconds: float):
    """Creates an isolated per-job ByteTrack instance so concurrent or
    sequential videos never share mutable tracker state."""
    yolo_detector._ensure_writable_ultralytics_dir()
    _ensure_lap_shim()
    from ultralytics.trackers.byte_tracker import BYTETracker

    args = SimpleNamespace(
        tracker_type="bytetrack",
        track_high_thresh=settings.BYTETRACK_TRACK_HIGH_THRESH,
        track_low_thresh=settings.BYTETRACK_TRACK_LOW_THRESH,
        new_track_thresh=settings.BYTETRACK_NEW_TRACK_THRESH,
        track_buffer=settings.BYTETRACK_TRACK_BUFFER,
        match_thresh=settings.BYTETRACK_MATCH_THRESH,
        fuse_score=True,
    )
    frame_rate = max(1, int(round(1.0 / max(interval_seconds, 0.1))))
    return BYTETracker(args, frame_rate=frame_rate)


def _resize_if_needed(frame, max_width: int):
    if max_width <= 0:
        return frame
    height, width = frame.shape[:2]
    if width <= max_width:
        return frame
    scale = max_width / float(width)
    new_height = max(int(round(height * scale)), 1)
    return cv2.resize(frame, (max_width, new_height), interpolation=cv2.INTER_AREA)


class FrameAnalysisSession:
    """
    Stateful per-clip / per-stream YOLO person detection + ByteTrack + zone +
    heatmap + queue + line-crossing accumulator. Shared by uploaded-file jobs,
    live RTSP/HTTP camera streams, and webcam sessions so analysis logic stays
    100% consistent across all video sources.
    """

    def __init__(
        self,
        job_id: str,
        interval_seconds: float,
        zones: Optional[dict] = None,
        line_config: Optional[dict] = None,
    ):
        self.job_id = job_id
        self.interval_seconds = max(float(interval_seconds or 1.0), 0.1)
        self.zones = zones or DEFAULT_ZONES
        self.active_line = line_config or DEFAULT_LINE_CONFIG

        self.model = _get_model()
        self.device = yolo_detector.get_device()
        self.use_half = self.device.startswith("cuda")
        self.use_bytetrack = self.model is not None and hasattr(self.model, "predict")
        self.tracker = _create_bytetracker(self.interval_seconds) if self.use_bytetrack else None

        try:
            import torch

            self.inference_ctx = torch.inference_mode
        except Exception:  # noqa: BLE001
            from contextlib import nullcontext

            self.inference_ctx = nullcontext

        self.track_frames = defaultdict(list)  # track_id -> [(frame_idx, norm_x, norm_y)]
        self.track_best_hist = {}  # track_id -> (area, hist_vector)
        self.zone_hits_per_frame = defaultdict(lambda: defaultdict(int))
        self.frame_detection_counts = defaultdict(int)
        self.zone_totals = defaultdict(int)
        self.heatmap_counts = [[0 for _ in range(HEATMAP_GRID_COLS)] for _ in range(HEATMAP_GRID_ROWS)]
        self.best_preview = {"count": -1, "frame": None, "boxes": []}
        self.processed_frames = 0
        self.latest_person_count = 0

    @property
    def model_available(self) -> bool:
        return self.model is not None

    def process_frame(self, frame_idx: int, frame) -> dict:
        if self.model is None or frame is None:
            return {"personCount": 0, "boxes": []}

        frame = _resize_if_needed(frame, settings.ANALYSIS_MAX_WIDTH)
        height, width = frame.shape[:2]
        self.processed_frames += 1

        frame_boxes = []
        detections_to_record = []

        if self.use_bytetrack:
            with _predict_lock, self.inference_ctx():
                results = self.model.predict(
                    frame,
                    classes=[0],
                    conf=settings.YOLO_CONF,
                    imgsz=settings.YOLO_IMGSZ,
                    device=self.device,
                    half=self.use_half,
                    verbose=False,
                )
            boxes = results[0].boxes if results else None
            if boxes is not None and len(boxes) > 0:
                det_np = boxes.cpu().numpy()
                tracked = self.tracker.update(det_np, frame)
                for row in tracked:
                    x1, y1, x2, y2, track_id = row[0], row[1], row[2], row[3], int(row[4])
                    cx = (x1 + x2) * 0.5
                    cy = (y1 + y2) * 0.5
                    detections_to_record.append((cx, cy, track_id))
                    frame_boxes.append((int(x1), int(y1), int(x2), int(y2), track_id))
        else:
            with _predict_lock, self.inference_ctx():
                results = self.model.track(frame, persist=True, tracker="bytetrack.yaml", classes=[0], verbose=False)
            boxes = results[0].boxes if results else None
            if boxes is not None and boxes.id is not None:
                xywh = boxes.xywh.cpu().tolist()
                xyxy = boxes.xyxy.cpu().tolist() if hasattr(boxes, "xyxy") else None
                track_ids = boxes.id.int().cpu().tolist()
                for idx_b, ((x, y, _w, _h), track_id) in enumerate(zip(xywh, track_ids)):
                    detections_to_record.append((x, y, track_id))
                    if xyxy and idx_b < len(xyxy):
                        bx1, by1, bx2, by2 = xyxy[idx_b]
                        frame_boxes.append((int(bx1), int(by1), int(bx2), int(by2), track_id))

        for bx1, by1, bx2, by2, tid in frame_boxes:
            area = max(0, bx2 - bx1) * max(0, by2 - by1)
            prev_area = self.track_best_hist.get(tid, (-1, None))[0]
            if area > prev_area and area > 200:
                hist = _hsv_torso_histogram(frame, bx1, by1, bx2, by2)
                if hist:
                    self.track_best_hist[tid] = (area, hist)

        if len(detections_to_record) > self.best_preview["count"]:
            self.best_preview = {"count": len(detections_to_record), "frame": frame.copy(), "boxes": frame_boxes}

        self.latest_person_count = len(detections_to_record)
        for cx, cy, track_id in detections_to_record:
            self.frame_detection_counts[frame_idx] += 1
            norm_x = min(max(float(cx) / width, 0.0), 1.0)
            norm_y = min(max(float(cy) / height, 0.0), 1.0)
            self.track_frames[track_id].append((frame_idx, norm_x, norm_y))

            grid_c = min(int(norm_x * HEATMAP_GRID_COLS), HEATMAP_GRID_COLS - 1)
            grid_r = min(int(norm_y * HEATMAP_GRID_ROWS), HEATMAP_GRID_ROWS - 1)
            self.heatmap_counts[grid_r][grid_c] += 1

            zone = _zone_for_point(norm_x, norm_y, self.zones)
            if zone:
                self.zone_hits_per_frame[frame_idx][zone] += 1
                self.zone_totals[zone] += 1

        return {"personCount": self.latest_person_count, "boxes": frame_boxes}

    def get_live_snapshot(self) -> dict:
        in_count, out_count = _count_line_crossings(self.track_frames, self.active_line)
        total_det = sum(self.frame_detection_counts.values())
        avg_concurrent = total_det / max(self.processed_frames, 1)
        most_active_zone = max(self.zone_totals.items(), key=lambda kv: kv[1])[0] if self.zone_totals else None
        return {
            "processedFrames": self.processed_frames,
            "latestPersonCount": self.latest_person_count,
            "totalVisitors": len(self.track_frames),
            "inCount": in_count,
            "outCount": out_count,
            "trafficLevel": _traffic_level(avg_concurrent) if self.processed_frames else "LOW",
            "mostActiveZone": most_active_zone,
        }

    def finalize(self, total_sample_slots: Optional[int] = None, preview_out_path: Optional[str] = None) -> dict:
        if self.model is None:
            return {"available": False, "error": yolo_detector.get_load_error() or "YOLO model unavailable"}

        if self.processed_frames == 0:
            return {"available": True, "isEstimate": True, "totalVisitors": 0, "note": "No readable frames to analyze."}

        frame_count = total_sample_slots if total_sample_slots and total_sample_slots > 0 else self.processed_frames

        # ---- Per-track summary: dwell time, path, zones visited ----
        tracks = []
        for track_id, points in self.track_frames.items():
            points.sort(key=lambda p: p[0])
            first_idx, last_idx = points[0][0], points[-1][0]
            dwell_seconds = max((last_idx - first_idx) * self.interval_seconds, 0.0)
            zones_visited = sorted(
                {_zone_for_point(px, py, self.zones) for _, px, py in points if _zone_for_point(px, py, self.zones)}
            )

            tracks.append(
                {
                    "trackId": str(track_id),
                    "enteredAtSeconds": round((first_idx - 1) * self.interval_seconds, 1),
                    "exitedAtSeconds": round((last_idx - 1) * self.interval_seconds, 1),
                    "dwellSeconds": round(dwell_seconds, 1),
                    "path": [{"x": round(px, 4), "y": round(py, 4), "frameIndex": fi} for fi, px, py in points],
                    "zonesVisited": zones_visited,
                }
            )

        total_visitors = len(tracks)
        avg_dwell_seconds = round(sum(t["dwellSeconds"] for t in tracks) / total_visitors, 1) if total_visitors else 0.0

        in_count, out_count = _count_line_crossings(self.track_frames, self.active_line)
        track_hists = {tid: pair[1] for tid, pair in self.track_best_hist.items() if pair[1]}
        returning_visitors, new_visitors = _match_and_update_reid_gallery(track_hists, self.job_id, total_visitors)

        # ---- Zone traffic / heatmap (intensity relative to the busiest zone) & per-zone dwell ----
        zone_avg_dwells = _compute_zone_avg_dwells(self.track_frames, self.zones, self.interval_seconds)
        max_zone_total = max(self.zone_totals.values()) if self.zone_totals else 0
        zone_summaries = [
            {
                "zoneName": name,
                "visitCount": self.zone_totals.get(name, 0),
                "intensityScore": round((self.zone_totals.get(name, 0) / max_zone_total) * 100, 1)
                if max_zone_total
                else 0.0,
                "avgDwellSeconds": zone_avg_dwells.get(name, 0.0),
            }
            for name in self.zones
        ]
        most_active_zone = max(zone_summaries, key=lambda z: z["visitCount"])["zoneName"] if zone_summaries else None

        # ---- Peak traffic window: split the sampled duration into 4 buckets ----
        duration_seconds = frame_count * self.interval_seconds
        bucket_count = min(4, max(1, frame_count))
        bucket_size = max(frame_count / bucket_count, 1)
        bucket_person_counts = [0] * bucket_count
        for frame_idx, det_count in self.frame_detection_counts.items():
            bucket = min(int((frame_idx - 1) / bucket_size), bucket_count - 1)
            bucket_person_counts[bucket] += det_count

        peak_bucket = max(range(bucket_count), key=lambda b: bucket_person_counts[b]) if bucket_person_counts else 0
        peak_start = peak_bucket * bucket_size * self.interval_seconds
        peak_end = min((peak_bucket + 1) * bucket_size * self.interval_seconds, duration_seconds)
        peak_traffic_window = f"{_format_video_time(peak_start)}-{_format_video_time(peak_end)} into the clip"

        avg_concurrent = sum(bucket_person_counts) / max(self.processed_frames, 1)
        traffic_level = _traffic_level(avg_concurrent)

        # ---- Checkout queue estimate: wait time measured strictly INSIDE Checkout zone ----
        queue = None
        if "Checkout" in self.zones:
            checkout_counts = [self.zone_hits_per_frame[fi].get("Checkout", 0) for fi in self.zone_hits_per_frame]
            checkout_waits = []
            for _tid, pts in self.track_frames.items():
                c_frames = [fi for fi, px, py in pts if _zone_for_point(px, py, self.zones) == "Checkout"]
                if c_frames:
                    wait_sec = max((max(c_frames) - min(c_frames)) * self.interval_seconds, 0.0)
                    checkout_waits.append(wait_sec)
            if checkout_counts or checkout_waits:
                queue = {
                    "zoneName": "Checkout",
                    "maxQueueLength": max(checkout_counts) if checkout_counts else 0,
                    "avgWaitTimeSeconds": round(sum(checkout_waits) / len(checkout_waits), 1)
                    if checkout_waits
                    else 0.0,
                }

        # ---- Save annotated keyframe preview (bounding boxes + zone overlays + counting line) ----
        if preview_out_path and self.best_preview["frame"] is not None:
            try:
                _write_preview_frame(
                    preview_out_path,
                    self.best_preview["frame"],
                    self.best_preview["boxes"],
                    self.zones,
                    line_config=self.active_line,
                )
            except Exception as exc:  # noqa: BLE001
                logger.warning(f"[video_analyzer] job={self.job_id} failed to write preview frame: {exc}")

        max_grid = max((max(row) for row in self.heatmap_counts), default=0)
        heatmap_grid = [
            [round((val / max_grid) * 100, 1) if max_grid else 0.0 for val in row]
            for row in self.heatmap_counts
        ]

        logger.info(
            f"[video_analyzer] job={self.job_id} device={self.device} processedFrames={self.processed_frames} "
            f"visitors={total_visitors} in={in_count} out={out_count} retEst={returning_visitors} "
            f"avgDwell={avg_dwell_seconds}s mostActiveZone={most_active_zone}"
        )

        return {
            "available": True,
            "isEstimate": True,
            "reidIsEstimate": True,
            "tracker": "ByteTrack",
            "device": self.device,
            "note": (
                "Visitor count uses anonymous ByteTrack tracks, and Returning Visitors is an approximate "
                "clothing color histogram match across recent clips (never face/identity recognition)."
            ),
            "processedFrames": self.processed_frames,
            "totalVisitors": total_visitors,
            "estimatedUniqueVisitors": total_visitors,
            "newVisitors": new_visitors,
            "returningVisitors": returning_visitors,
            "inCount": in_count,
            "outCount": out_count,
            "lineConfig": self.active_line,
            "avgDwellTimeSeconds": avg_dwell_seconds,
            "trafficLevel": traffic_level,
            "peakTrafficWindow": peak_traffic_window,
            "mostActiveZone": most_active_zone,
            "zones": zone_summaries,
            "heatmapGrid": heatmap_grid,
            "tracks": tracks,
            "queue": queue,
        }


def analyze_frames(
    job_id: str,
    frame_count: int,
    interval_seconds: float,
    zones: Optional[dict] = None,
    line_config: Optional[dict] = None,
    progress_callback: Optional[Callable[[int, int], None]] = None,
    deadline: Optional[float] = None,
) -> dict:
    """
    Runs YOLO person detection + per-job ByteTrack over every extracted frame
    for `job_id` (see frame_extractor.py - frames are named frame_0001.jpg,
    frame_0002.jpg, ... in FRAMES_DIR/<job_id>/) and returns the full analytics
    result.
    """
    session = FrameAnalysisSession(job_id=job_id, interval_seconds=interval_seconds, zones=zones, line_config=line_config)
    if not session.model_available:
        return {"available": False, "error": yolo_detector.get_load_error() or "YOLO model unavailable"}

    frames_dir = os.path.join(settings.FRAMES_DIR, job_id)
    for frame_idx in range(1, frame_count + 1):
        if deadline is not None and time.monotonic() > deadline:
            raise ServiceError(
                f"Video analysis exceeded maximum processing time ({settings.MAX_PROCESSING_SECONDS}s)",
                status_code=504,
            )

        frame_path = os.path.join(frames_dir, f"frame_{frame_idx:04d}.jpg")
        if not os.path.exists(frame_path):
            continue

        frame = cv2.imread(frame_path)
        if frame is None:
            logger.warning(f"[video_analyzer] job={job_id} could not read {frame_path}, skipping")
            continue

        session.process_frame(frame_idx, frame)
        if progress_callback and (frame_idx % 5 == 0 or frame_idx == frame_count):
            progress_callback(session.processed_frames, frame_count)

    return session.finalize(
        total_sample_slots=frame_count,
        preview_out_path=os.path.join(frames_dir, "preview.jpg"),
    )


def analyze_frame_list(
    frames: list,
    job_id: str,
    interval_seconds: float = 1.0,
    zones: Optional[dict] = None,
    line_config: Optional[dict] = None,
) -> dict:
    """Runs the shared FrameAnalysisSession over an in-memory frame list (e.g. browser webcam capture)."""
    session = FrameAnalysisSession(job_id=job_id, interval_seconds=interval_seconds, zones=zones, line_config=line_config)
    if not session.model_available:
        return {"available": False, "error": yolo_detector.get_load_error() or "YOLO model unavailable"}

    for idx, frame in enumerate(frames, start=1):
        session.process_frame(idx, frame)

    frames_dir = os.path.join(settings.FRAMES_DIR, job_id)
    return session.finalize(
        total_sample_slots=len(frames),
        preview_out_path=os.path.join(frames_dir, "preview.jpg"),
    )


def _write_preview_frame(
    out_path: str, frame, boxes: list, zones: dict, line_config: Optional[dict] = None
) -> None:
    """Draws zone polygons, doorway counting line, and ByteTrack person bounding boxes."""
    height, width = frame.shape[:2]
    overlay = frame.copy()
    palette = [(139, 92, 246), (16, 185, 129), (245, 158, 11), (59, 130, 246)]  # BGR-friendly accents
    for idx, (zone_name, polygon) in enumerate(zones.items()):
        color = palette[idx % len(palette)]
        pts = np.array([[int(px * width), int(py * height)] for px, py in polygon], dtype=np.int32)
        if len(pts) >= 3:
            cv2.fillPoly(overlay, [pts], color)
            cv2.polylines(frame, [pts], True, color, 2)
            label_x = int(pts[:, 0].min()) + 8
            label_y = max(int(pts[:, 1].min()) + 24, 24)
            cv2.putText(frame, zone_name, (label_x, label_y), cv2.FONT_HERSHEY_SIMPLEX, 0.65, color, 2)
    cv2.addWeighted(overlay, 0.14, frame, 0.86, 0, frame)

    if line_config and line_config.get("p1") and line_config.get("p2"):
        p1 = line_config["p1"]
        p2 = line_config["p2"]
        pt1 = (int(float(p1[0]) * width), int(float(p1[1]) * height))
        pt2 = (int(float(p2[0]) * width), int(float(p2[1]) * height))
        cv2.line(frame, pt1, pt2, (153, 72, 236), 3)
        cv2.putText(
            frame,
            "IN / OUT LINE",
            (min(pt1[0], pt2[0]) + 6, max(min(pt1[1], pt2[1]) + 20, 22)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            (153, 72, 236),
            2,
        )

    for x1, y1, x2, y2, track_id in boxes:
        cv2.rectangle(frame, (x1, y1), (x2, y2), (16, 185, 129), 2)
        cv2.putText(
            frame,
            f"ID #{track_id}",
            (x1, max(y1 - 8, 18)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.55,
            (16, 185, 129),
            2,
        )
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    cv2.imwrite(out_path, frame)


video_analyzer_service = {"analyze_frames": analyze_frames}
