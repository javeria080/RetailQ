"""
The YOLO model must be loaded ONCE per process and shared between the
startup preload, the /yolo/status check (yolo_detector.py) and the
per-video analysis (video_analyzer.py), and the load must be BOUNDED IN
TIME so a stuck network download cannot hang a video on "Processing".
A fake `ultralytics` module stands in for the real (heavy) package, so no
weights are downloaded.

Run (from cv-service/):  python -m unittest discover -s tests -t .
"""
import os
import sys
import threading
import time
import types
import unittest
from unittest.mock import patch

from app.config import settings
from app.services import video_analyzer, yolo_detector


def _fake_ultralytics(constructed, *, fail=False, delay=0.0):
    class FakeYOLO:
        names = {0: "person"}

        def __init__(self, name):
            constructed.append(name)
            time.sleep(delay)
            if fail:
                raise RuntimeError("weights not found")

    module = types.ModuleType("ultralytics")
    module.YOLO = FakeYOLO
    return module


class SharedModelTests(unittest.TestCase):
    def setUp(self):
        self._saved = (yolo_detector._model, yolo_detector._load_error, yolo_detector._attempted)
        yolo_detector._model, yolo_detector._load_error, yolo_detector._attempted = None, None, False

    def tearDown(self):
        yolo_detector._model, yolo_detector._load_error, yolo_detector._attempted = self._saved

    def test_analyzer_and_detector_share_one_model_instance(self):
        constructed = []
        with patch.dict(sys.modules, {"ultralytics": _fake_ultralytics(constructed)}):
            from_detector = yolo_detector.get_model()
            from_analyzer = video_analyzer._get_model()
            status = yolo_detector.get_status()

        self.assertIsNotNone(from_detector)
        self.assertIs(from_detector, from_analyzer)
        self.assertEqual(len(constructed), 1, "the model was loaded more than once")
        self.assertTrue(status["available"])
        self.assertEqual(status["classCount"], 1)

    def test_concurrent_first_calls_load_the_model_once(self):
        constructed = []
        results = []
        with patch.dict(sys.modules, {"ultralytics": _fake_ultralytics(constructed, delay=0.05)}):
            threads = [threading.Thread(target=lambda: results.append(yolo_detector.get_model())) for _ in range(8)]
            for t in threads:
                t.start()
            for t in threads:
                t.join()

        self.assertEqual(len(constructed), 1)
        self.assertEqual(len({id(r) for r in results}), 1)

    def test_a_failed_load_is_remembered_and_not_retried(self):
        constructed = []
        with patch.dict(sys.modules, {"ultralytics": _fake_ultralytics(constructed, fail=True)}):
            self.assertIsNone(yolo_detector.get_model())
            self.assertIsNone(video_analyzer._get_model())
            self.assertIsNone(yolo_detector.get_model())

        self.assertEqual(len(constructed), 1)
        self.assertIn("weights not found", yolo_detector.get_load_error())
        status = yolo_detector.get_status()
        self.assertFalse(status["available"])
        self.assertIn("weights not found", status["error"])

    def test_analyzer_reports_the_shared_loaders_error(self):
        constructed = []
        with patch.dict(sys.modules, {"ultralytics": _fake_ultralytics(constructed, fail=True)}):
            result = video_analyzer.analyze_frames("job-1", frame_count=1, interval_seconds=2.0)

        self.assertFalse(result["available"])
        self.assertIn("weights not found", result["error"])


class ShutdownTests(unittest.TestCase):
    def test_a_hung_download_does_not_stop_the_process_from_exiting(self):
        """An abandoned load must not be joined at interpreter exit, or a
        truly hung download would stop the service from shutting down."""
        import subprocess
        import textwrap
        from pathlib import Path

        script = textwrap.dedent(
            """
            import sys, time, types
            fake = types.ModuleType("ultralytics")
            class YOLO:
                def __init__(self, name):
                    time.sleep(30)          # a download that never finishes
            fake.YOLO = YOLO
            sys.modules["ultralytics"] = fake

            from app.config import settings
            settings.MODEL_LOAD_TIMEOUT_SECONDS = 0.2
            from app.services import yolo_detector
            assert yolo_detector.get_model() is None
            print("done")
            """
        )
        root = Path(__file__).resolve().parents[1]
        env = dict(os.environ, PYTHONPATH=os.pathsep.join(filter(None, [str(root), os.environ.get("PYTHONPATH", "")])))

        started = time.monotonic()
        result = subprocess.run([sys.executable, "-c", script], cwd=root, env=env, capture_output=True, text=True, timeout=25)
        elapsed = time.monotonic() - started

        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("done", result.stdout)
        self.assertLess(elapsed, 10, f"process took {elapsed:.1f}s to exit - the abandoned load blocked shutdown")


class LoadTimeoutTests(unittest.TestCase):
    """The fix: a model download that never finishes must fail cleanly."""

    def setUp(self):
        self._saved = (yolo_detector._model, yolo_detector._load_error, yolo_detector._attempted)
        yolo_detector._model, yolo_detector._load_error, yolo_detector._attempted = None, None, False

    def tearDown(self):
        yolo_detector._model, yolo_detector._load_error, yolo_detector._attempted = self._saved

    def test_default_timeout_is_configured(self):
        self.assertEqual(settings.MODEL_LOAD_TIMEOUT_SECONDS, 60)

    def test_a_load_that_exceeds_the_timeout_fails_cleanly_and_quickly(self):
        constructed = []
        with patch.dict(sys.modules, {"ultralytics": _fake_ultralytics(constructed, delay=2.0)}), \
             patch.object(settings, "MODEL_LOAD_TIMEOUT_SECONDS", 0.2):
            started = time.monotonic()
            model = yolo_detector.get_model()
            elapsed = time.monotonic() - started

        self.assertIsNone(model)
        self.assertLess(elapsed, 1.5, "get_model() waited for the stuck load instead of timing out")
        self.assertIn("took longer than", yolo_detector.get_load_error())
        self.assertIn("YOLO_MODEL_NAME", yolo_detector.get_load_error())

    def test_a_timed_out_load_is_not_retried(self):
        constructed = []
        with patch.dict(sys.modules, {"ultralytics": _fake_ultralytics(constructed, delay=2.0)}), \
             patch.object(settings, "MODEL_LOAD_TIMEOUT_SECONDS", 0.2):
            yolo_detector.get_model()
            started = time.monotonic()
            self.assertIsNone(yolo_detector.get_model())
            self.assertIsNone(video_analyzer._get_model())
            elapsed = time.monotonic() - started

        self.assertEqual(len(constructed), 1)
        self.assertLess(elapsed, 0.5, "a remembered failure must return immediately")

    def test_status_and_analyzer_report_the_timeout_instead_of_hanging(self):
        with patch.dict(sys.modules, {"ultralytics": _fake_ultralytics([], delay=2.0)}), \
             patch.object(settings, "MODEL_LOAD_TIMEOUT_SECONDS", 0.2):
            status = yolo_detector.get_status()
            analysis = video_analyzer.analyze_frames("job-timeout", frame_count=1, interval_seconds=2.0)

        self.assertFalse(status["available"])
        self.assertIn("took longer than", status["error"])
        self.assertFalse(analysis["available"])
        self.assertIn("took longer than", analysis["error"])

    def test_a_load_inside_the_timeout_succeeds(self):
        constructed = []
        with patch.dict(sys.modules, {"ultralytics": _fake_ultralytics(constructed, delay=0.05)}), \
             patch.object(settings, "MODEL_LOAD_TIMEOUT_SECONDS", 5):
            model = yolo_detector.get_model()

        self.assertIsNotNone(model)
        self.assertIsNone(yolo_detector.get_load_error())


class PipelineHardeningTests(unittest.TestCase):
    def test_corrupted_video_fails_cleanly_instead_of_hanging(self):
        import tempfile
        from app.services import frame_extractor
        from app.core.exceptions import ServiceError

        with tempfile.NamedTemporaryFile(suffix=".mp4", delete=False) as tf:
            tf.write(b"not a real mp4 video payload")
            bad_path = tf.name
        try:
            with self.assertRaises(ServiceError):
                frame_extractor.extract_frames(bad_path, "corrupt-job-test")
        finally:
            if os.path.exists(bad_path):
                os.remove(bad_path)

    def test_recover_stale_jobs_marks_interrupted_processing_as_failed(self):
        import tempfile
        from app.services import job_store

        with tempfile.TemporaryDirectory() as tmpdir, patch.object(settings, "JOBS_DIR", tmpdir):
            job_store.create_job("stale-1", status="PROCESSING", stage="analyzing_frames", originalFileName="a.mp4", storedFileName="a.mp4", fileSizeMb=1.0)
            job_store.create_job("done-1", status="PROCESSED", stage="completed", originalFileName="b.mp4", storedFileName="b.mp4", fileSizeMb=1.0)
            recovered = job_store.recover_stale_jobs()
            self.assertEqual(recovered, 1)
            stale_job = job_store.get_job("stale-1")
            done_job = job_store.get_job("done-1")
            self.assertEqual(stale_job["status"], "FAILED")
            self.assertEqual(stale_job["stage"], "failed")
            self.assertEqual(done_job["status"], "PROCESSED")


if __name__ == "__main__":
    unittest.main()
