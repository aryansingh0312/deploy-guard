import hashlib
import json
from pathlib import Path
import tempfile
import unittest

import numpy as np

from evaluate_ghalogs import choose, evaluate, prepare, workflow_summary

from train_ghalogs import FEATURES, compare, load_inputs


class TrainingTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        (self.root / "processed").mkdir()
        self.splits = {}
        self.write("train", "train", [0, 0, 0, 1])
        self.write("validation", "val", [0, 1, 0, 1])

    def write(self, name, prefix, labels):
        header = ",".join(("sample_id", *FEATURES, "failure"))
        data = (header + "\n" + "".join(
            f"{prefix}{i},{i % 2},0,1,0,1,{label}\n"
            for i, label in enumerate(labels)
        )).encode()
        (self.root / "processed" / f"{name}.csv").write_bytes(data)
        self.splits[name] = dict(rows=len(labels), failures=sum(labels),
                                 sha256=hashlib.sha256(data).hexdigest(), workflows=1)
        (self.root / "ghalogs-splits.json").write_text(json.dumps(dict(
            version=1, features=FEATURES, target="failure", splits=self.splits
        )))

    def test_comparison_without_holdouts(self):
        report = compare(self.root)["validation"]
        self.assertEqual(len(report), 5)
        self.assertEqual(report["prevalence"]["mean_score"], 0.25)
        self.assertEqual(report["majority"]["confusion"], [[2, 0], [2, 0]])
        self.assertEqual(report["logistic"]["average_precision"], 1)

    def test_overlap(self):
        self.write("validation", "train", [1, 0])
        with self.assertRaisesRegex(ValueError, "repeated"):
            load_inputs(self.root)

    def test_threshold_tie_prefers_fewer_alerts(self):
        self.assertEqual(choose(np.array([1, 0, 0, 1]), np.array([.9, .8, .7, .6])), .9)

    def test_changed_decision_stops_before_holdout_access(self):
        decision = prepare(self.root)[0]
        decision["threshold"] = 0
        with self.assertRaisesRegex(ValueError, "decision"):
            evaluate(self.root, decision)

    def test_equal_workflow_weight(self):
        result = workflow_summary(["a", "b", "c"], {"a": 1, "b": 1, "c": 2},
                                  np.array([0, 0, 1]), np.zeros(3))
        self.assertEqual(result["macro_brier"], 0.5)

    def test_frozen_evaluation(self):
        decision = prepare(self.root)[0]
        with (self.root / "processed/cohort.jsonl").open("w") as out:
            for name in ("test", "unseen"):
                self.write(name, name, [0, 1, 1, 0])
                for i in range(4):
                    print(json.dumps(dict(run=f"{name}{i}", workflow=name)), file=out)
        result = evaluate(self.root, decision)
        self.assertEqual(result["threshold"], decision["threshold"])
        self.assertEqual(result["test"]["overall"]["confusion"], [[1, 1], [1, 1]])
        self.assertEqual(result["unseen"]["by_trigger"]["push"]["rows"], 2)

    def test_changed_file(self):
        (self.root / "processed/train.csv").write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "digest"):
            load_inputs(self.root)

    def test_invalid_label(self):
        self.write("train", "train", [0, 1, 2])
        with self.assertRaisesRegex(ValueError, "outcomes"):
            load_inputs(self.root)
