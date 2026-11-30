"""
RETAILQ CV Service - Video Job Schemas
`status` intentionally mirrors the Node backend's Prisma `VideoStatus`
enum (PENDING/PROCESSING/PROCESSED/FAILED) so the two systems never
need a translation table. `stage` carries the finer-grained detail
Node doesn't need to model but the dashboard/logs benefit from.
"""
from enum import Enum
from typing import Optional

from pydantic import BaseModel, Field


class VideoStatus(str, Enum):
    PENDING = "PENDING"
    PROCESSING = "PROCESSING"
    PROCESSED = "PROCESSED"
    FAILED = "FAILED"


class ProcessingStage(str, Enum):
    QUEUED = "queued"
    VALIDATING = "validating"
    EXTRACTING_METADATA = "extracting_metadata"
    EXTRACTING_FRAMES = "extracting_frames"
    ANALYZING_FRAMES = "analyzing_frames"
    COMPLETED = "completed"
    FAILED = "failed"


class VideoMetadata(BaseModel):
    durationSeconds: float
    fps: float
    frameCount: int
    width: int
    height: int
    codec: Optional[str] = None


class FrameExtractionSummary(BaseModel):
    framesExtracted: int = 0
    intervalSeconds: float
    directory: Optional[str] = None


class VideoJob(BaseModel):
    jobId: str
    originalFileName: str
    storedFileName: str
    contentType: Optional[str] = None
    fileSizeMb: float
    status: VideoStatus
    stage: ProcessingStage
    progress: int = 0
    errorMessage: Optional[str] = None
    metadata: Optional[VideoMetadata] = None
    frames: Optional[FrameExtractionSummary] = None
    # YOLO person-tracking + zone/dwell/heatmap analytics (see
    # app/services/video_analyzer.py). Left as a loose dict rather than
    # a strict sub-schema since its shape legitimately varies (e.g. no
    # `queue` key at all when no Checkout zone is configured) - the
    # Node backend's videos.service.js is the consumer that maps this
    # onto VisitorAnalytics/HeatmapAnalytics/QueueAnalytics/
    # TrackingAnalytics rows.
    analytics: Optional[dict] = None
    createdAt: str
    updatedAt: str


class UploadAcceptedResponse(BaseModel):
    jobId: str
    originalFileName: str
    fileSizeMb: float
    status: VideoStatus
    stage: ProcessingStage
    metadata: Optional[VideoMetadata] = None
    message: str = Field(default="Video accepted. Frame extraction is running in the background.")
