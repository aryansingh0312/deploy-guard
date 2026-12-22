"""Build v1 retrospective research partitions. No provider or database access."""
from collections import Counter
import csv
from datetime import datetime, timezone
import hashlib
import json
import math

from extract_ghalogs import OUTPUT, STAGE
from fetch_ghalogs import MD5

NAMES = ("train", "validation", "test", "unseen")
FEATURES = ("is_pull_request", "hour_sin", "hour_cos", "weekday_sin", "weekday_cos")
VALIDATION = datetime(2023, 10, 1, tzinfo=timezone.utc)
TEST = datetime(2023, 11, 1, tzinfo=timezone.utc)
FREEZE = datetime(2023, 12, 1, tzinfo=timezone.utc)


def held_out(repo):
    return int(repo, 16) % 5 == 0


def partition(row):
    created = datetime.fromisoformat(row["created"])
    if created >= FREEZE:
        return "outside_window"
    if held_out(row["repo"]) and created < TEST:
        return "held_out_earlier"
    if created < VALIDATION:
        name, end = "train", VALIDATION
    elif created < TEST:
        name, end = "validation", TEST
    else:
        name, end = ("unseen" if held_out(row["repo"]) else "test"), FREEZE
    # Screen late updates conservatively. This is not proof of label visibility.
    updated = datetime.fromisoformat(row["updated"]) if row["updated"] else None
    if updated is None or not created <= updated < end:
        return "missing_or_late_update"
    return name


def encode(event, created):
    if event not in ("push", "pull_request"):
        raise ValueError("Unsupported event")
    stamp = datetime.fromisoformat(created).astimezone(timezone.utc)
    hour = math.tau * stamp.hour / 24
    day = math.tau * stamp.weekday() / 7
    return (int(event == "pull_request"), *(round(v, 10) for v in
            (math.sin(hour), math.cos(hour), math.sin(day), math.cos(day))))


def split(rows):
    # A shared commit can link multiple PRs, and a PR can have multiple commits.
    # Union their identifiers so even indirect links stay together.
    parents = {}

    def root(key):
        parents.setdefault(key, key)
        while parents[key] != key:
            parents[key] = parents[parents[key]]
            key = parents[key]
        return key

    seen = set()
    for row in rows:
        if row["run"] in seen:
            raise ValueError("Duplicate run identity")
        seen.add(row["run"])
        for pr in row["prs"]:
            parents[root(pr)] = root(row["change"])

    groups = {}
    assignments = []
    for row in rows:
        name = partition(row)
        assignments.append(name)
        if name in NAMES:
            group = root(row["change"])
            if groups.setdefault(group, name) != name:
                groups[group] = "cross_boundary_group"

    excluded = Counter()
    parts = {name: [] for name in NAMES}
    for row, name in zip(rows, assignments):
        if name in NAMES:
            name = groups[root(row["change"])]
        if name in NAMES:
            parts[name].append(row)
        else:
            excluded[name] += 1
    for part in parts.values():
        part.sort(key=lambda row: (row["created"], row["run"]))
    return parts, excluded


def validate(parts):
    used = set()
    repos = set()
    for name in NAMES:
        part = parts[name]
        if not part:
            raise ValueError(f"Empty split: {name}")
        keys = set()
        for row in part:
            if partition(row) != name or row["failure"] not in (0, 1):
                raise ValueError("Invalid split membership or label")
            if name == "unseen" and row["repo"] in repos:
                raise ValueError("Held-out repository overlap")
            if name != "unseen":
                repos.add(row["repo"])
            keys.update((row["run"], row["change"], *row["prs"]))
        if used.intersection(keys):
            raise ValueError("Shared run, commit or PR across splits")
        used.update(keys)
    if not (parts["train"][-1]["created"] < parts["validation"][0]["created"] and
            parts["validation"][-1]["created"] < min(parts[n][0]["created"] for n in ("test", "unseen"))):
        raise ValueError("Time windows overlap")


def write_part(path, rows, training_repos):
    with path.open("w", encoding="ascii", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(("sample_id", *FEATURES, "failure"))
        for row in rows:
            writer.writerow((row["run"], *encode(row["event"], row["created"]), row["failure"]))
    repos = {row["repo"] for row in rows}
    return {
        "rows": len(rows), "failures": sum(row["failure"] for row in rows),
        "repositories": len(repos), "repositories_seen_in_train": len(repos & training_repos),
        "workflows": len({row["workflow"] for row in rows}),
        "linked_pr_rows": sum(bool(row["prs"]) for row in rows),
        "first_created": rows[0]["created"], "last_created": rows[-1]["created"],
        "sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
    }


def prepare(stage=STAGE, output=OUTPUT):
    with stage.open(encoding="utf-8") as stream:
        rows = [json.loads(line) for line in stream]
    parts, excluded = split(rows)
    validate(parts)
    if len(rows) != sum(map(len, parts.values())) + sum(excluded.values()):
        raise ValueError("Split totals do not reconcile")
    training_repos = {row["repo"] for row in parts["train"]}
    manifest = {
        "version": 1, "source": "10.5281/zenodo.10154920", "file_md5": MD5,
        "features": FEATURES, "target": "failure", "input_rows": len(rows),
        "holdout": "repository token modulo 5 equals 0",
        "validation_start": VALIDATION.isoformat(), "test_start": TEST.isoformat(),
        "freeze": FREEZE.isoformat(), "excluded": dict(excluded),
        "splits": {name: write_part(output / f"{name}.csv", part, training_repos)
                   for name, part in parts.items()},
    }
    text = json.dumps(manifest, indent=2, sort_keys=True) + "\n"
    (output / "manifest.json").write_text(text, encoding="utf-8", newline="\n")
    return text


if __name__ == "__main__":
    print(prepare(), end="")
