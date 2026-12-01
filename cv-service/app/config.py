"""
RETAILQ CV Service - Centralized Configuration
"""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    HOST: str = "0.0.0.0"
    PORT: int = 8002
    SERVICE_NAME: str = "retailq-cv-service"
    API_PREFIX: str = "/api/v1"

    INTERNAL_API_KEY: str = "internal_cv_service_key"
    BACKEND_BASE_URL: str = "http://localhost:5000/api/v1"

    # ----------------------------------------------------------------
    # Storage layout (all under STORAGE_ROOT, created on startup - see
    # app/services/job_store.py and app/main.py):
    #   uploads/  - original uploaded video files, named "<job_id><ext>"
    #   frames/   - <job_id>/frame_0001.jpg... extracted per job. This
    #               doubles as the "temporary processing storage" the
    #               pipeline works in - safe to purge per-job once a
    #               later phase's analytics have consumed the frames.
    #   jobs/     - <job_id>.json - the job/status/result record. A
    #               single JSON file is BOTH the status tracker and the
    #               result store (the pipeline updates it in place as
    #               it progresses through stages, then it holds the
    #               final result once COMPLETED/FAILED). No database
    #               dependency needed for this foundation phase.
    # ----------------------------------------------------------------
    STORAGE_ROOT: str = "app/storage"
    UPLOAD_DIR: str = "app/storage/uploads"
    FRAMES_DIR: str = "app/storage/frames"
    JOBS_DIR: str = "app/storage/jobs"

    MAX_UPLOAD_SIZE_MB: int = 500
    UPLOAD_CHUNK_SIZE_BYTES: int = 1024 * 1024  # 1MB - streamed to disk, never buffered whole in memory
    ALLOWED_VIDEO_EXTENSIONS: str = ".mp4,.avi,.mov"
    MIN_DURATION_SECONDS: float = 0.5

    # Frame extraction defaults - one frame every N seconds (time-based
    # sampling is robust to variable frame rates), capped at
    # MAX_FRAMES_PER_VIDEO so a long video can't fill the disk or make
    # analysis run forever. video_analyzer.py runs YOLO + ByteTrack over
    # exactly these sampled frames.
    FRAME_EXTRACTION_INTERVAL_SECONDS: float = 1.0
    MAX_FRAMES_PER_VIDEO: int = 150
    ANALYSIS_MAX_WIDTH: int = 960
    YOLO_IMGSZ: int = 640
    YOLO_CONF: float = 0.25
    MAX_PROCESSING_SECONDS: int = 300

    # ByteTrack parameters (anonymous person tracking across sampled frames)
    BYTETRACK_TRACK_HIGH_THRESH: float = 0.5
    BYTETRACK_TRACK_LOW_THRESH: float = 0.1
    BYTETRACK_NEW_TRACK_THRESH: float = 0.6
    BYTETRACK_TRACK_BUFFER: int = 30
    BYTETRACK_MATCH_THRESH: float = 0.8

    # Configurable crowding thresholds (average concurrent people per sampled frame)
    TRAFFIC_LOW_MAX: float = 1.0
    TRAFFIC_MEDIUM_MAX: float = 3.0

    # Cross-clip anonymous appearance re-identification threshold (Bhattacharyya similarity 0..1)
    REID_SIMILARITY_THRESHOLD: float = 0.72

    # Optional bounded live RTSP / HTTP / webcam stream worker
    ENABLE_LIVE_STREAM: bool = True
    LIVE_STREAM_SOURCE: str = ""
    LIVE_STREAM_MAX_FRAMES: int = 300
    LIVE_STREAM_DEFAULT_FRAME_SKIP: int = 5
    LIVE_STREAM_RECONNECT_ATTEMPTS: int = 3
    LIVE_STREAM_RECONNECT_DELAY_SECONDS: float = 1.5

    # Person-detection model. yolo_detector.py loads it ONCE per process;
    # video_analyzer.py (the actual per-video analysis) and the
    # /yolo/status environment check both reuse that single instance.
    YOLO_MODEL_NAME: str = "yolov8n.pt"

    # If "yolov8n.pt" isn't already cached locally, Ultralytics tries to
    # download it from GitHub the first time YOLO(...) is called - with
    # NO built-in timeout. On a machine with no/slow/firewalled internet
    # (very common on a real store's network), that call can hang
    # indefinitely, leaving a video stuck on "Processing" forever. This
    # bounds that call so it fails cleanly instead. For a real offline
    # deployment, set YOLO_MODEL_NAME to a local file path (download the
    # .pt file once, ship it with the service) so no network call ever
    # happens at runtime.
    MODEL_LOAD_TIMEOUT_SECONDS: int = 60

    LOG_LEVEL: str = "INFO"

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def allowed_extensions_list(self):
        return [ext.strip().lower() for ext in self.ALLOWED_VIDEO_EXTENSIONS.split(",") if ext.strip()]

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"


settings = Settings()

