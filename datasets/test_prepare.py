import csv
import io
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from extract_ghalogs import extract
from prepare_ghalogs import FEATURES, encode, partition, prepare, split, validate
from test_ghalogs import fixture


def row(key, date="2023-08-01", repo="1", **changes):
    created = date + "T00:00:00+00:00"
    result = {"repo": repo, "workflow": "w", "change": "change-" + key, "run": "run-" + key,
              "created": created, "updated": created, "failure": 1, "event": "push", "prs": []}
    return {**result, **changes}


def cohort():
    return [row("t"), row("v", "2023-10-01"), row("f", "2023-11-01"), row("u", "2023-11-01", "5")]


class PreparationTests(unittest.TestCase):
    def test_projection_limits_and_duplicate_metadata(self):
        first = fixture(7, updated_at="2023-09-30T23:32:00Z", pull_requests=[{"id": 11}])
        last = fixture(7, updated_at="2023-09-30T23:40:00Z", pull_requests=[{"id": 12}])
        result = io.StringIO()
        extract([last, first], result)
        saved = json.loads(result.getvalue())
        self.assertEqual(saved["updated"], "2023-09-30T23:40:00+00:00")
        self.assertEqual(len(saved["prs"]), 2)
        self.assertNotIn("sensitive", result.getvalue())
        self.assertNotIn("a" * 40, result.getvalue())
        self.assertEqual(saved["failure"], 0)

    def test_update_boundaries(self):
        for update in (None, "2023-07-01T00:00:00+00:00", "2023-10-01T00:00:00+00:00"):
            self.assertEqual(partition(row("x", updated=update)), "missing_or_late_update")
        self.assertEqual(partition(row("x", "2023-12-01")), "outside_window")
        self.assertEqual(partition(row("x", repo="a")), "held_out_earlier")

    def test_crossing_change_and_linked_pr_chain_are_purged(self):
        data = cohort() + [
            row("a", prs=["pr1"]), row("b", prs=["pr1", "pr2"]),
            row("c", "2023-10-15", prs=["pr2"]),
            row("d", "2023-11-20", change="same"),
            row("e", "2023-11-21", "5", change="same"),
        ]
        parts, rejected = split(data)
        validate(parts)
        self.assertEqual(rejected, {"cross_boundary_group": 5})
        self.assertEqual(parts, split(cohort())[0])

    def test_duplicate_runs_and_injected_overlap_fail_closed(self):
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            split(cohort() + [row("t")])
        parts, _ = split(cohort())
        parts["test"][0]["change"] = "change-t"
        with self.assertRaisesRegex(ValueError, "Shared"):
            validate(parts)

    def test_calendar_is_utc_and_label_independent(self):
        monday = encode("pull_request", "2023-10-02T00:00:00Z")
        self.assertEqual(monday, (1, 0, 1, 0, 1))
        self.assertEqual(monday, encode("pull_request", "2023-10-02T05:30:00+05:30"))
        with self.assertRaises(ValueError):
            encode("schedule", "2023-10-02T00:00:00Z")

    def test_reproducible_csv_schema_and_holdout(self):
        with TemporaryDirectory() as folder:
            path = Path(folder)
            stage = path / "cohort.jsonl"
            results = []
            data = cohort() + [row("z", "2023-08-01", failure=0)]
            for order in (data, reversed(data)):
                stage.write_text("".join(json.dumps(r) + "\n" for r in order), encoding="utf-8")
                results.append(prepare(stage, path))
            self.assertEqual(results[0], results[1])
            report = json.loads(results[0])["splits"]
            self.assertEqual(report["unseen"]["repositories_seen_in_train"], 0)
            self.assertEqual(report["train"]["failures"], 1)
            with (path / "train.csv").open() as stream:
                self.assertEqual(next(csv.reader(stream)), ["sample_id", *FEATURES, "failure"])


if __name__ == "__main__":
    unittest.main()
