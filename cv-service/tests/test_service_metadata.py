"""The service must not describe itself with stale, wrong 'foundation only' wording."""
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class StaleWordingTests(unittest.TestCase):
    def test_main_no_longer_claims_there_is_no_detection(self):
        text = (ROOT / "app" / "main.py").read_text()
        self.assertNotIn("no detection/analytics yet", text)
        self.assertNotIn("CV Service Foundation", text)

    def test_env_example_no_longer_says_yolo_is_unused(self):
        text = (ROOT / ".env.example").read_text()
        self.assertNotIn("not used by the current pipeline", text)
        self.assertNotIn("Foundation only", text)


class StartupPreloadWiringTests(unittest.TestCase):
    """main.py must preload the model through the shared loader at startup."""

    def test_main_preloads_through_the_shared_loader(self):
        text = (ROOT / "app" / "main.py").read_text()
        self.assertIn("from app.services.yolo_detector import get_model as preload_yolo_model", text)
        self.assertIn("preload_yolo_model()", text)
        # one loader only: main.py must not import a second one from the analyzer
        self.assertNotIn("video_analyzer import _get_model", text)

    def test_timeout_setting_is_documented_in_env_example(self):
        env = (ROOT / ".env.example").read_text()
        self.assertIn("MODEL_LOAD_TIMEOUT_SECONDS=60", env)

    def test_root_endpoint_keeps_its_phase_key(self):
        # API shape: the root response has always had a `phase` field.
        self.assertIn('"phase":', (ROOT / "app" / "main.py").read_text())


class InternalSecurityTests(unittest.TestCase):
    def test_require_internal_api_key_uses_constant_time_compare_and_checks_header(self):
        import asyncio
        from unittest.mock import patch
        from app.core.exceptions import ServiceError
        from app.core.security import require_internal_api_key
        from app import config

        security_src = (ROOT / "app" / "core" / "security.py").read_text()
        self.assertIn("hmac.compare_digest", security_src)

        with patch.object(config.settings, "INTERNAL_API_KEY", "test-secret-key"):
            with self.assertRaises(ServiceError) as missing:
                asyncio.run(require_internal_api_key(None))
            self.assertEqual(missing.exception.status_code, 401)

            with self.assertRaises(ServiceError) as wrong:
                asyncio.run(require_internal_api_key("wrong-key"))
            self.assertEqual(wrong.exception.status_code, 401)

            asyncio.run(require_internal_api_key("test-secret-key"))


if __name__ == "__main__":
    unittest.main()
