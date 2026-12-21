# GHALogs metadata audit

This local research tool screens the [GHALogs archive](https://doi.org/10.5281/zenodo.10154920)
for a retrospective CI experiment. It does not feed DeployGuard's dashboard,
write to PostgreSQL or train a model.

## Reproduce from the repository root

Use Python 3.11 or later. The scripts use only the standard library.
Allow at least 1.1 GB of free disk space plus memory for the run index.

```powershell
python -m unittest discover -s datasets -v
python datasets/fetch_ghalogs.py
python datasets/audit_ghalogs.py
```

- The downloader fetches only `runs.json.gz` from Zenodo record 10154920.
  It uses four workers and writes ordered ranges to `datasets/raw/`.
  Run one downloader at a time. If interrupted, rerun the same command.
  A partial file is never an accepted release.
- The expected size is 1,063,390,519 bytes. The publisher's MD5
  `d6c83b48b14351b16766ca1f01290e87` checks transfer integrity.
  The audit verifies both again and streams the gzip file to EOF.
- A missing or malformed JSON line stops the audit. The parser holds one
  raw record at a time. It retains a compact in-memory index of identities
  and screening fields to handle duplicates across the entire release.
  The result is aggregate JSON on standard output. Progress goes to stderr.

## Cohort accounting

Require public repository metadata, matching positive integer attempt
numbers in the envelope and metadata, attempt one, and positive repository
and run IDs. Deduplicate by repository and run ID. Count all extra rows
separately. If copies disagree on the screened fields or availability flags,
exclude the entire identity, even if a later copy agrees with the first.
This does not certify equality of fields outside the screening projection.

Among unique identities require push or pull_request, completed success or
failure, a workflow ID, 40-character hexadecimal head SHA and timezone-aware
creation time. The target is first-attempt failure conditional on these
filters. The report accounts for every input row once as either retained,
an extra row or an exclusion. Months use UTC creation dates.

A repository, workflow or SHA group is counted only within this screened
sample. A shared repository/SHA can represent multiple real runs. Group
these together in evaluation. A projected field counts as present if its
metadata value is neither null, an empty list nor an empty string. Zero is
a valid measurement. Field presence alone cannot prove observation time.

## Privacy and attribution

The source metadata includes personal data, nested commit information
and log-derived summaries. Keep the raw archive and partial downloads local.
Do not share or commit them. The audit exports no account identifiers, raw
IDs, SHAs, branch names, messages, paths, logs or free-text examples. It
excludes execution duration, current results and log summaries as predictors.
Repository and run keys are used only in memory for auditing.

Source credit goes to Florent Moriconi, Thomas Durieux, Jean-Rémi Falleri,
Aurélien Francillon and Raphaël Troncy, [GHALogs, MSR 2025](https://github.com/D2KLab/gha-dataset).
See the [collection paper](https://www.eurecom.fr/publication/8240/download/sec-publi-8240.pdf)
and [Zenodo record](https://zenodo.org/records/10154920). Source data and
the accompanying derived aggregate report are under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
DeployGuard filtered, deduplicated and aggregated the run metadata.
No endorsement by the authors is implied.
