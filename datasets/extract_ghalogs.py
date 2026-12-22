"""Local M2.1 staging. Keep only grouping keys, split timestamps, event and label."""
import gzip
import hashlib
import json
from pathlib import Path

from audit_ghalogs import audit, positive, records, utc
from fetch_ghalogs import FILE, verify

OUTPUT = Path(__file__).parent / "processed"
STAGE = OUTPUT / "cohort.jsonl"


def token(kind, *ids):
    # Stable pseudonyms for grouping. These do not anonymize public identifiers.
    return hashlib.sha256(":".join(map(str, (kind, *ids))).encode()).hexdigest()[:32]


def extract(rows, output):
    extra = {}

    def enrich():
        for row in rows:
            m = row.get("metadata") if isinstance(row, dict) else None
            if isinstance(m, dict) and isinstance(m.get("repository"), dict):
                repo = m["repository"].get("id")
                run = m.get("id")
                if (positive(repo) and positive(run) and m["repository"].get("private") is False
                        and positive(row.get("run_attempt")) and positive(m.get("run_attempt"))
                        and row["run_attempt"] == m["run_attempt"] == 1):
                    updated = utc(m.get("updated_at"))
                    links = m.get("pull_requests")
                    prs = {pr["id"] for pr in links if isinstance(pr, dict) and positive(pr.get("id"))} \
                        if isinstance(links, list) else set()
                    # All known PR links matter. A duplicate must never move the label proxy earlier.
                    if (repo, run) in extra:
                        old, previous = extra[repo, run]
                        updated = max(old, updated) if old and updated else None
                        prs.update(previous)
                    extra[repo, run] = updated, prs
            yield row

    def keep(repo, run, workflow, sha, created, event, conclusion):
        updated, prs = extra.pop((repo, run))
        record = {
            "repo": token("repo", repo), "run": token("run", repo, run),
            "workflow": token("workflow", repo, workflow),
            "change": token("sha", sha),
            "prs": sorted(token("pr", repo, p) for p in prs),
            "created": created.isoformat(),
            "updated": updated.isoformat() if updated else None,
            "event": event, "failure": int(conclusion == "failure"),
        }
        output.write(json.dumps(record, separators=(",", ":")) + "\n")

    return audit(enrich(), keep)


def main():
    verify(FILE)
    OUTPUT.mkdir(exist_ok=True)
    temporary = STAGE.with_suffix(".part")
    with gzip.open(FILE, "rb") as source, temporary.open("w", encoding="utf-8", newline="\n") as output:
        report = extract(records(source), output)
    expected = json.loads(Path(__file__).with_name("ghalogs-summary.json").read_text(encoding="utf-8"))
    if report != {k: v for k, v in expected.items() if k not in ("source", "file_md5")}:
        raise ValueError("Screened population differs from the M1.4 audit")
    temporary.replace(STAGE)
    print(f"Verified {report['retrospective_rows']:,} screened records against M1.4.")


if __name__ == "__main__":
    main()
