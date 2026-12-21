import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import fetch_ghalogs as fetcher
from audit_ghalogs import audit, records


def fixture(run_id, **changes):
    metadata = dict(id=run_id, repository={"id": 77, "private": False},
                    workflow_id=91, head_sha="a"*40, status="completed", conclusion="success",
                    event="push", created_at="2023-10-01T00:30:00+01:00", run_attempt=1)
    metadata.update(changes)
    return {"metadata": metadata, "run_attempt": metadata["run_attempt"],
            "log_insights": {"author": "sensitive fixture"}}


class CohortTests(unittest.TestCase):
    def test_grouping_privacy_and_time(self):
        rows = [fixture(1, display_title="sensitive fixture"),
                fixture(2, event="pull_request", conclusion="failure", additions=0)]
        result = audit(rows)
        self.assertEqual(result["failure_fraction"], 0.5)
        self.assertEqual(result["created_months"], {"2023-09": 2})
        self.assertEqual(result["repository_shas"], 1)
        self.assertEqual(result["rows_sharing_repository_sha"], 2)
        self.assertEqual(result["repositories_with_both_labels"], 1)
        self.assertEqual(result["nonempty_metadata_fields"]["additions"], 1)
        self.assertNotIn("sensitive", json.dumps(result))
        self.assertNotIn("a"*40, json.dumps(result))

    def test_conflicting_duplicate_is_permanently_excluded(self):
        rows = [fixture(1), fixture(1), fixture(2), fixture(2, conclusion="failure"), fixture(2)]
        result = audit(rows)
        self.assertEqual(result, audit(reversed(rows)))
        self.assertEqual(result["retrospective_rows"], 1)
        self.assertEqual(result["extra_identity_rows"], 3)
        self.assertEqual(result["excluded"], {"conflicting_identity": 1})

    def test_invalid_or_unsupported_rows_do_not_become_negative_labels(self):
        rows = [None, fixture(1, repository={"id": 77, "private": True}),
                fixture(2, run_attempt=2), fixture(3, run_attempt=True),
                fixture(4, event="schedule"), fixture(5, conclusion="timed_out"),
                fixture(6, created_at="2023-01-01"), fixture(7, workflow_id=None),
                fixture(8, head_sha="short"), fixture(9, status="in_progress"),
                fixture(None), {**fixture(10), "run_attempt": 2}]
        result = audit(rows)
        self.assertEqual(sum(result["excluded"].values()), len(rows))
        self.assertIsNone(result["failure_fraction"])

    def test_malformed_json_names_only_line_number(self):
        with self.assertRaisesRegex(ValueError, "^Invalid JSON at line 2$"):
            list(records(io.BytesIO(b'{}\nsensitive fixture\n')))


class DownloadTests(unittest.TestCase):
    def test_mismatched_range_is_never_appended(self):
        with patch.object(fetcher, "urlopen") as open_url:
            response = open_url.return_value.__enter__.return_value
            response.status = 206
            response.headers = {"Content-Range": "bytes 1-3/4"}
            with self.assertRaisesRegex(ValueError, "range"):
                fetcher.read_block(0)
            response.read.assert_not_called()

    def test_wrong_file_aborts(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "run"
            path.write_bytes(b"invalid")
            with patch.object(fetcher, "SIZE", 7):
                with self.assertRaises(ValueError):
                    fetcher.verify(path)

    def test_resume_from_contiguous_prefix(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "runs.json.gz"
            path.with_suffix(".gz.part").write_bytes(b"ab")
            with patch.object(fetcher, "FILE", path), patch.object(fetcher, "SIZE", 4), \
                    patch.object(fetcher, "read_block", return_value=b"cd") as read, \
                    patch.object(fetcher, "verify") as verify:
                fetcher.fetch()
                read.assert_called_once_with(2)
                verify.assert_called_once()
                self.assertEqual(path.read_bytes(), b"abcd")


if __name__ == "__main__":
    unittest.main()
