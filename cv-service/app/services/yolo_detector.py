"""
RETAILQ CV Service - Shared YOLO Model Loader + Environment Check
This module owns the ONE YOLO model instance for the whole process:

  - get_model() / get_load_error() - used by video_analyzer.py, which
    runs the actual per-video person tracking, and by main.py, which
    preloads the model at startup. Everything reuses this module's
    loader rather than loading its own copy of the weights.
  - get_status() - used by GET /video/yolo/status to confirm the
    Ultralytics/PyTorch stack is installed and the model loads, without
    running inference on any video.

Loading is lazy (the first caller pays for it), thread-safe, and
BOUNDED IN TIME:

  * Thread-safe: the analyzer runs in a background thread while
    /yolo/status (and the startup preload) can be hit at the same time;
    a lock guarantees the model is loaded exactly once.
  * Time-bounded: if `YOLO_MODEL_NAME` isn't already a downloaded file,
    Ultralytics fetches it over the network inside YOLO(...), with NO
    built-in timeout. On a store network with no/slow/firewalled internet
    that call can hang forever and leave a video stuck on "Processing".
    The load therefore runs in a worker thread and is abandoned after
    MODEL_LOAD_TIMEOUT_SECONDS, so it fails cleanly instead. The worker is
    a DAEMON thread on purpose: Python cannot kill a stuck thread, and a
    non-daemon one (e.g. a ThreadPoolExecutor worker) is joined when the
    interpreter exits, so a hung download would stop the service from
    shutting down. For a real offline deployment, set YOLO_MODEL_NAME to a
    local .pt file path so no network call ever happens at runtime.
  * Remembered failures: if loading fails or times out, that is recorded
    and NOT retried on every call (an environment without torch /
    ultralytics, or without internet, stays "unavailable" until the
    process is restarted).
"""
import os
import threading
from typing import Optional

from app.config import settings
from app.logger import logger

_model = None
_load_error: Optional[str] = None
_attempted = False
_lock = threading.Lock()


def _ensure_writable_ultralytics_dir() -> None:
    """Ensure Ultralytics uses a writable config directory when the OS user
    config directory is unavailable or read-only."""
    if os.environ.get("YOLO_CONFIG_DIR"):
        return
    try:
        appdata = os.environ.get("APPDATA") or os.path.expanduser("~")
        candidate = os.path.join(appdata, "Ultralytics")
        os.makedirs(candidate, exist_ok=True)
        probe = os.path.join(candidate, ".write_test")
        with open(probe, "w", encoding="utf-8") as fh:
            fh.write("ok")
        os.remove(probe)
    except OSError:
        fallback = os.path.abspath(os.path.join(settings.STORAGE_ROOT, ".ultralytics"))
        os.makedirs(fallback, exist_ok=True)
        os.environ["YOLO_CONFIG_DIR"] = fallback


def get_device() -> str:
    """Returns 'cuda:0' when a CUDA GPU is available, otherwise 'cpu'."""
    try:
        import torch

        return "cuda:0" if torch.cuda.is_available() else "cpu"
    except Exception:  # noqa: BLE001
        return "cpu"


def _load_model_blocking():
    """The actual (potentially slow/blocking) model construction. If
    `YOLO_MODEL_NAME` isn't a path to an already-downloaded file,
    Ultralytics fetches it over the network here - the call that used to
    be able to hang forever with no timeout."""
    _ensure_writable_ultralytics_dir()
    from ultralytics import YOLO  # heavy optional import - only touched here

    model = YOLO(settings.YOLO_MODEL_NAME)
    device = get_device()
    if device != "cpu" and hasattr(model, "to"):
        model.to(device)
    return model


class ModelLoadTimeout(Exception):
    """The model did not finish loading within MODEL_LOAD_TIMEOUT_SECONDS."""


def _load_with_timeout(timeout_seconds: float):
    """Runs _load_model_blocking() in a daemon thread and waits at most
    `timeout_seconds` for it. Returns the model, re-raises whatever the
    load raised, or raises ModelLoadTimeout if it is still running (the
    abandoned daemon thread is harmless and cannot block process exit)."""
    outcome: dict = {}

    def worker():
        try:
            outcome["model"] = _load_model_blocking()
        except BaseException as exc:  # noqa: BLE001 - handed back to the caller below
            outcome["error"] = exc

    thread = threading.Thread(target=worker, name="yolo-model-load", daemon=True)
    thread.start()
    thread.join(timeout_seconds)

    if thread.is_alive():
        raise ModelLoadTimeout()
    if "error" in outcome:
        raise outcome["error"]
    return outcome["model"]


def _try_load() -> None:
    global _model, _load_error, _attempted
    if _attempted:
        return
    with _lock:
        if _attempted:  # another thread finished loading while we waited
            return

        try:
            _model = _load_with_timeout(settings.MODEL_LOAD_TIMEOUT_SECONDS)
            logger.info(f"[yolo_detector] loaded model '{settings.YOLO_MODEL_NAME}'")
        except ModelLoadTimeout:
            _load_error = (
                f"Loading '{settings.YOLO_MODEL_NAME}' took longer than {settings.MODEL_LOAD_TIMEOUT_SECONDS}s "
                "(likely trying to download it with no/slow internet access). Pre-download the model file and "
                "set YOLO_MODEL_NAME to its local path to fix this permanently."
            )
            logger.error(f"[yolo_detector] {_load_error}")
        except Exception as exc:  # noqa: BLE001 - any failure is reportable, not fatal
            _load_error = str(exc)
            logger.warning(f"[yolo_detector] model failed to load: {exc}")
        finally:
            _attempted = True


def get_model():
    """Returns the shared YOLO model, loading it on first use (bounded by
    MODEL_LOAD_TIMEOUT_SECONDS), or None if it could not be loaded (see
    get_load_error())."""
    _try_load()
    return _model


def get_load_error() -> Optional[str]:
    """Why the model failed to load, or None if it loaded / hasn't been tried."""
    return _load_error


def get_status() -> dict:
    """Reports whether the PyTorch/YOLO environment is functional.
    Does NOT run inference on any video - see video_analyzer.py for that."""
    model = get_model()

    if model is None:
        return {
            "available": False,
            "modelName": settings.YOLO_MODEL_NAME,
            "error": _load_error,
        }

    try:
        import torch  # noqa: F401  (imported to report torch's own device/version info)

        device = "cuda" if torch.cuda.is_available() else "cpu"
        torch_version = torch.__version__
    except Exception:  # noqa: BLE001
        device = "unknown"
        torch_version = "unknown"

    return {
        "available": True,
        "modelName": settings.YOLO_MODEL_NAME,
        "device": device,
        "torchVersion": torch_version,
        "classCount": len(model.names) if hasattr(model, "names") else None,
    }
