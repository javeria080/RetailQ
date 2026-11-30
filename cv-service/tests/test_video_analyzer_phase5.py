import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.exceptions import ServiceError
from app.main import app
from app.services import live_stream, video_analyzer as va


class Phase5CVTests(unittest.TestCase):
    def test_line_crossing_counts_directional_in_and_out(self):
        line = {"p1": [0.5, 0.0], "p2": [0.5, 1.0], "inDirection": "positive"}
        # For vector p1=(0.5,0) -> p2=(0.5,1): dx=0, dy=1.
        # cross = 0*(y-0) - 1*(x-0.5) = 0.5 - x -> left (x < 0.5) is positive, right (x > 0.5) is negative
        tracks = {
            1: [(1, 0.7, 0.5), (2, 0.6, 0.5), (3, 0.4, 0.5), (4, 0.3, 0.5)],  # neg -> pos = IN
            2: [(1, 0.3, 0.5), (2, 0.4, 0.5), (3, 0.6, 0.5)],  # pos -> neg = OUT
        }
        in_cnt, out_cnt = va._count_line_crossings(tracks, line)
        self.assertEqual(in_cnt, 1)
        self.assertEqual(out_cnt, 1)

    def test_reid_gallery_estimates_returning_visitors_across_clips(self):
        with tempfile.TemporaryDirectory() as tmp:
            gallery_path = os.path.join(tmp, "reid.json")
            h1 = [1.0, 0.0, 0.0, 0.0]
            h2 = [0.0, 1.0, 0.0, 0.0]
            ret1, new1 = va._match_and_update_reid_gallery({"1": h1}, "job-1", 1, gallery_path=gallery_path, threshold=0.8)
            self.assertEqual((ret1, new1), (0, 1))

            # Second clip sees same histogram (returning) + novel histogram (new)
            ret2, new2 = va._match_and_update_reid_gallery({"1": h1, "2": h2}, "job-2", 2, gallery_path=gallery_path, threshold=0.8)
            self.assertEqual((ret2, new2), (1, 1))

    def test_live_stream_worker_refuses_start_when_disabled_by_default(self):
        with patch.object(live_stream.settings, "ENABLE_LIVE_STREAM", False):
            with self.assertRaises(ServiceError) as ctx:
                live_stream.start_stream("0")
            self.assertEqual(ctx.exception.status_code, 403)

    def test_live_stream_status_route_reports_disabled_state(self):
        with TestClient(app) as client:
            res = client.get(
                "/api/v1/video/stream/status",
                headers={"X-Internal-Api-Key": live_stream.settings.INTERNAL_API_KEY},
            )
            self.assertEqual(res.status_code, 200)
            self.assertFalse(res.json()["data"]["enabled"])


if __name__ == "__main__":
    unittest.main()
