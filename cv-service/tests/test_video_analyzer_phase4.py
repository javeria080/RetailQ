import unittest
from unittest.mock import patch

from app.services import video_analyzer as va


class Phase4BehaviorTests(unittest.TestCase):
    def test_traffic_level_respects_configurable_thresholds(self):
        with patch.object(va.settings, "TRAFFIC_LOW_MAX", 2.0), patch.object(va.settings, "TRAFFIC_MEDIUM_MAX", 5.0):
            self.assertEqual(va._traffic_level(1.5), "LOW")
            self.assertEqual(va._traffic_level(3.0), "MEDIUM")
            self.assertEqual(va._traffic_level(5.5), "HIGH")

    def test_zone_avg_dwells_computes_contiguous_stays_per_zone(self):
        zones = {
            "Entrance": [[0.0, 0.0], [0.5, 0.0], [0.5, 1.0], [0.0, 1.0]],
            "Checkout": [[0.5, 0.0], [1.0, 0.0], [1.0, 1.0], [0.5, 1.0]],
        }
        track_frames = {
            # Track 1 spends 3s in Entrance (frames 1..4) and 2s in Checkout (frames 5..7)
            1: [(1, 0.2, 0.5), (2, 0.2, 0.5), (3, 0.3, 0.5), (4, 0.3, 0.5), (5, 0.7, 0.5), (6, 0.7, 0.5), (7, 0.8, 0.5)],
            # Track 2 spends 1s in Entrance (frames 1..2)
            2: [(1, 0.1, 0.5), (2, 0.2, 0.5)],
        }
        dwells = va._compute_zone_avg_dwells(track_frames, zones, interval_seconds=1.0)
        # Track 1 spent 3.0s in Entrance, Track 2 spent 1.0s -> avg 2.0s
        self.assertEqual(dwells["Entrance"], 2.0)
        # Track 1 spent 2.0s in Checkout -> avg 2.0s
        self.assertEqual(dwells["Checkout"], 2.0)


if __name__ == "__main__":
    unittest.main()
