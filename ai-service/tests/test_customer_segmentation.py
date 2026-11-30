"""Unit tests for the pure RFM helpers in app/ml/customer_segmentation.py."""
import unittest

import pandas as pd

from app.ml import customer_segmentation as cs


class QuintileScoreTests(unittest.TestCase):
    def test_spreads_distinct_values_across_all_five_scores(self):
        series = pd.Series(range(1, 11))
        scores = cs._quintile_score(series, higher_is_better=True)
        self.assertEqual(sorted(scores.unique().tolist()), [1, 2, 3, 4, 5])
        self.assertEqual(int(scores.iloc[0]), 1)
        self.assertEqual(int(scores.iloc[-1]), 5)

    def test_lower_is_better_inverts_the_scale(self):
        series = pd.Series(range(1, 11))  # e.g. recency in days: small = recent = good
        scores = cs._quintile_score(series, higher_is_better=False)
        self.assertEqual(int(scores.iloc[0]), 5)
        self.assertEqual(int(scores.iloc[-1]), 1)

    def test_tied_values_do_not_crash(self):
        scores = cs._quintile_score(pd.Series([3, 3, 3, 3, 3, 3]), higher_is_better=True)
        self.assertEqual(len(scores), 6)
        self.assertTrue(scores.between(1, 5).all())

    def test_small_sample_falls_back_instead_of_failing(self):
        scores = cs._quintile_score(pd.Series([10, 20, 30]), higher_is_better=True)
        self.assertEqual(len(scores), 3)
        self.assertTrue(scores.between(1, 5).all())
        self.assertLess(int(scores.iloc[0]), int(scores.iloc[-1]))


class LabelSegmentTests(unittest.TestCase):
    def test_standard_rfm_rules(self):
        self.assertEqual(cs._label_segment(5, 5), "CHAMPIONS")
        self.assertEqual(cs._label_segment(3, 3), "LOYAL_CUSTOMERS")
        self.assertEqual(cs._label_segment(5, 1), "NEW_CUSTOMERS")
        self.assertEqual(cs._label_segment(3, 2), "POTENTIAL_LOYALIST")
        self.assertEqual(cs._label_segment(1, 5), "CANT_LOSE")
        self.assertEqual(cs._label_segment(2, 3), "AT_RISK")
        self.assertEqual(cs._label_segment(1, 1), "LOST")
        self.assertEqual(cs._label_segment(2, 2), "HIBERNATING")


if __name__ == "__main__":
    unittest.main()
