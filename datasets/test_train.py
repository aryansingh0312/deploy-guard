import hashlib
import json
from pathlib import Path
import tempfile
import unittest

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
                                 sha256=hashlib.sha256(data).hexdigest())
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

    def test_changed_file(self):
        (self.root / "processed/train.csv").write_bytes(b"changed")
        with self.assertRaisesRegex(ValueError, "digest"):
            load_inputs(self.root)

    def test_invalid_label(self):
        self.write("train", "train", [0, 1, 2])
        with self.assertRaisesRegex(ValueError, "outcomes"):
            load_inputs(self.root)
