import json
import unittest

import numpy as np

from export_baseline import verify
from offline_baseline import ARTIFACT, read_baseline, replay, score_row
from train_ghalogs import fit_logistic


class BaselineTests(unittest.TestCase):
    def test_replay_across_timezone_and_day_boundary(self):
        push = replay("push", "2023-10-01T19:00:00-05:00")
        self.assertEqual(push, replay("push", "2023-10-02T00:00:00Z"))
        self.assertEqual(push["usage"], "offline_only")
        self.assertEqual(push["score"], 0.168398112)
        self.assertFalse(push["above_or_equal"])
        self.assertTrue(replay("pull_request", "2023-10-02T00:00:00Z")["above_or_equal"])

    def test_bad_input(self):
        with self.assertRaises(ValueError):
            replay("push", "2023-10-02T00:00:00")
        with self.assertRaises(ValueError):
            replay("schedule", "2023-10-02T00:00:00Z")

    def test_unreviewed_changes_rejected(self):
        for key, value in (("usage", "live"), ("threshold", 0), ("features", [])):
            data = json.loads(ARTIFACT.read_text())
            data[key] = value
            with self.assertRaisesRegex(ValueError, "Unreviewed"):
                read_baseline(json.dumps(data))

    def test_threshold_inclusive(self):
        self.assertEqual(score_row(dict(weights=[0], intercept=0, threshold=.5), [1]),
                         (.5, True))

    def test_synthetic_round_trip_and_drift(self):
        x = np.array([[0], [1], [0], [1]])
        model = fit_logistic(x, np.array([0, 1, 0, 1]))
        data = dict(weights=model.coef_[0].tolist(), intercept=float(model.intercept_[0]),
                    threshold=.5)
        verify(model, json.loads(json.dumps(data)), x)
        data["weights"][0] += .01
        with self.assertRaisesRegex(ValueError, "mismatch"):
            verify(model, data, x)
