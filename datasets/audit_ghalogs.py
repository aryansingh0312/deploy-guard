"""Aggregate retrospective GitHub Actions metadata only. No row-level output."""
from collections import Counter
from datetime import datetime, timezone
import gzip
import json
import re
import sys

from fetch_ghalogs import FILE, MD5, verify

EVENTS = ("push", "pull_request")
OUTCOMES = ("success", "failure")
# Presence checks only. Similar field names cannot prove as-of availability.
PROBES = ("changed_files", "additions", "deletions", "files", "received_at",
          "prior_runs", "failure_rate", "run_started_at", "pull_requests")


def positive(value):
    return type(value) is int and value > 0


def utc(value):
    if isinstance(value, str):
        try:
            stamp = datetime.fromisoformat(value)
            if stamp.tzinfo:
                return stamp.astimezone(timezone.utc)
        except (ValueError, OverflowError):
            pass
    return None


def records(stream):
    for number, line in enumerate(stream, 1):
        try:
            yield json.loads(line)
        except (ValueError, RecursionError):
            raise ValueError(f"Invalid JSON at line {number}") from None
        if number % 100000 == 0:
            print(f"Read {number:,} records", file=sys.stderr, flush=True)


def audit(rows, on_keep=None):
    excluded = Counter()
    # IDs are used only for deduplication and group counts, never exported.
    first = {}
    duplicate_rows = 0
    total = 0
    for row in rows:
        total += 1
        m = row.get("metadata") if isinstance(row, dict) else None
        if not isinstance(m, dict):
            excluded["missing_metadata"] += 1
            continue
        repo = m.get("repository")
        if not isinstance(repo, dict) or repo.get("private") is not False:
            excluded["unverified_public_repo"] += 1
            continue
        attempt = m.get("run_attempt")
        if not positive(attempt) or not positive(row.get("run_attempt")) or attempt != row["run_attempt"]:
            excluded["ambiguous_attempt"] += 1
            continue
        if attempt != 1:
            excluded["rerun"] += 1
            continue
        key = (repo.get("id"), m.get("id"))
        if not all(map(positive, key)):
            excluded["missing_identity"] += 1
            continue
        # Keep only fields used in the audit. Never derive features from log_insights.
        projection = (m.get("workflow_id"), m.get("head_sha"), utc(m.get("created_at")),
                      m.get("event"), m.get("status"), m.get("conclusion"),
                      tuple(m.get(name) not in (None, [], "") for name in PROBES))
        if key in first:
            duplicate_rows += 1
            if first[key] != projection:
                first[key] = None
        else:
            first[key] = projection

    labels = {event: Counter(success=0, failure=0) for event in EVENTS}
    projects, workflows, fields, months = Counter(), Counter(), Counter(), Counter()
    changes = Counter()
    by_class = {name: set() for name in OUTCOMES}
    earliest = latest = None
    for (repo_id, run_id), item in first.items():
        if item is None:
            excluded["conflicting_identity"] += 1
            continue
        workflow, sha, created, event, status, conclusion, present = item
        if event not in EVENTS:
            excluded["other_trigger"] += 1
        elif status != "completed" or conclusion not in OUTCOMES:
            excluded["nonbinary_or_incomplete"] += 1
        elif not positive(workflow) or not isinstance(sha, str) or not re.fullmatch("[0-9a-f]{40}", sha):
            excluded["invalid_workflow_or_sha"] += 1
        elif created is None:
            excluded["invalid_creation_time"] += 1
        else:
            if on_keep is not None:
                on_keep(repo_id, run_id, workflow, sha, created, event, conclusion)
            labels[event][conclusion] += 1
            projects[repo_id] += 1
            workflows[(repo_id, workflow)] += 1
            changes[(repo_id, sha)] += 1
            by_class[conclusion].add(repo_id)
            earliest = min(earliest or created, created)
            latest = max(latest or created, created)
            months[created.date().isoformat()[:7]] += 1
            fields.update(name for name, exists in zip(PROBES, present) if exists)

    kept = sum(projects.values())
    failures = sum(stats["failure"] for stats in labels.values())
    if total != kept + duplicate_rows + sum(excluded.values()):
        raise ValueError("Cohort accounting mismatch")
    return {
        "rows": total, "extra_identity_rows": duplicate_rows, "excluded": dict(excluded),
        "retrospective_rows": kept, "labels": labels,
        "failure_fraction": round(failures / kept, 6) if kept else None,
        "repositories": len(projects), "workflows": len(workflows), "repository_shas": len(changes),
        "rows_sharing_repository_sha": sum(n for n in changes.values() if n > 1),
        "single_observation_workflows": sum(n == 1 for n in workflows.values()),
        "workflows_with_at_most_five": sum(n <= 5 for n in workflows.values()),
        "repositories_with_both_labels": len(by_class["success"] & by_class["failure"]),
        "largest_repository_rows": max(projects.values(), default=0),
        "largest_workflow_rows": max(workflows.values(), default=0),
        "earliest_created": earliest.isoformat() if earliest else None,
        "latest_created": latest.isoformat() if latest else None,
        "created_months": dict(sorted(months.items())),
        "nonempty_metadata_fields": {name: fields[name] for name in PROBES},
    }


if __name__ == "__main__":
    verify(FILE)
    with gzip.open(FILE, "rb") as source:
        report = audit(records(source))
    report.update(source="10.5281/zenodo.10154920", file_md5=MD5)
    print(json.dumps(report, indent=2, sort_keys=True))
