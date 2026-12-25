# GHALogs metadata audit

This local research tool screens the [GHALogs archive](https://doi.org/10.5281/zenodo.10154920)
for a retrospective CI experiment. Training runs locally in memory without
writing to PostgreSQL. [Model Analytics](../apps/web/components/dashboard/model-analytics.tsx)
reads the committed aggregate evaluation separately from live workspace data.

## Reproduce from the repository root

Use Python 3.11 or later for the standard-library audit and preparation scripts.
Allow at least 1.1 GB of free disk space plus memory for the run index.

```powershell
python -m unittest discover -s datasets -p test_ghalogs.py -v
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

## M2.1 retrospective partitions

After fetching the archive, run the following from the repository root.

```powershell
python datasets/extract_ghalogs.py
python datasets/prepare_ghalogs.py
python -m unittest discover -s datasets -p test_prepare.py -v
```

Extraction verifies the compressed file and reuses the original M1.4
screening logic. It checks every aggregate against `ghalogs-summary.json`
before publishing `processed/cohort.jsonl`. Preparation creates four CSVs
and a local manifest. Keep the entire processed directory private. Even
hashed grouping keys can be linked back to public data.

### Research question

Among screened attempts, how informative are the trigger and UTC creation
time about the final failure label? This retrospective reference point
cannot establish feature visibility at a live webhook cutoff.

Use the manifest's five feature names as an explicit allowlist. The event
flag is one for pull requests and zero for pushes. Sine and cosine represent
hour of day and day of week on circles, so Sunday and Monday remain neighbors.
The transformations are fixed. No imputer, scaler or vocabulary is fitted.
Fit any future learned transformations exclusively on training data.
Keep `sample_id` for joins only and `failure` as the target (1 for failure).
Missing PR associations leave only the available SHA link. Absent churn,
file categories and historical counts stay out of the model.

### Split policy v1

- Use UTC creation time. Train before October 1, 2023, validate in October
  and test in November. December 1 is the exclusive end of the study.
- Reserve approximately 20% of repository IDs deterministically using the
  repository token modulo five. Drop earlier rows from that group. November
  rows form `unseen.csv`. Other November rows form `test.csv`, which can
  include naturally new repositories. The two evaluation sets are disjoint.
- Require creation ≤ provider update < end of that row's window. A missing,
  reversed or late update removes the row. For duplicate copies use the latest
  update and the union of known PR links. Any missing duplicate update excludes
  the row. This conservative screen may bias the sample toward shorter runs.
  Provider update time cannot prove when an outcome became available.
- Link equal commit SHAs even across repositories and join all available
  PR identifiers within each repository. Remove entire connected groups
  spanning retained splits. Identical content with different SHAs or missing
  PR associations can still escape these checks.
- Sort by creation time and run token. Reject duplicate run IDs, empty
  windows, overlapping groups and held-out repository contamination.
  Keep class prevalence intact. The aggregate manifest records counts,
  exclusions and file checksums. Reserve both final sets for evaluation.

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

## M2.2 validation comparison

After M2.1, use Python 3.13 (tested on 3.13.7) from the repository root.
Skip environment creation if already set up.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --only-binary=:all: -r datasets/requirements.txt
.\.venv\Scripts\python.exe -m unittest discover -s datasets -v
.\.venv\Scripts\python.exe datasets/train_ghalogs.py
```

The script checks train and validation against the committed split manifest.
Only training rows determine the majority, failure rate and logistic coefficients.
The deterministic default L2 logistic solver uses either the PR indicator alone
or all five bounded inputs. Balanced weights give each class equal total influence.
No resampling, fitted transforms, held-out CSV reads or model export occur.

[October validation results](ghalogs-validation.json) cover 64,912 runs.
Average precision (AP) summarizes precision weighted by increases in recall.
Brier is mean squared probability error, so lower is better. Confusion matrices
use actual rows and predicted columns, success first. At the diagnostic 0.5
threshold, precision is recorded as zero when no alerts fire.

Training failure prevalence was 18.62% and validation prevalence was 16.00%.
Ordinary logistic regression improved AP from 0.1600 (constant) and 0.1796
(trigger only) to 0.1890. Its Brier score was essentially tied with trigger only
(0.134338 vs 0.134335). All three missed every failure at 0.5.
Balancing barely changed AP and raised mean score to 50.58%, with 26,904 false
alerts for 6,387 true alerts. Raw weighted scores would overstate risk.

Carry ordinary logistic regression forward for validation threshold analysis.
Calendar features show little probability improvement and could reflect project
schedules. Defer more complex models until stronger pre-run evidence is available.
No deployment threshold or prospective performance claim follows from these results.

## M2.3 frozen November evaluation

From the M2.2 environment, the original experiment ran these steps in order.
Both held-out sets have now been evaluated. Replays reproduce this experiment.
Future tuning needs fresh evidence for an independent final check.

```powershell
.\.venv\Scripts\python.exe datasets/evaluate_ghalogs.py select
.\.venv\Scripts\python.exe datasets/evaluate_ghalogs.py evaluate
```

Selection fits ordinary logistic regression on training alone and rounds scores
to ten decimals. The [October decision](ghalogs-decision.json) maximizes F1
(harmonic mean of precision and recall), preferring fewer alerts on ties.
Evaluation recomputes and checks the decision before opening either November CSV.
It reuses the split hashes and duplicate checks from training. M2.1 separates
changes, linked PRs and runs across partitions. Only the event and UTC calendar
enter the model. Workflow tokens from cohort.jsonl join by run for scoring only.

| Partition | Rows | Failure rate | AP | Precision | Recall | F1 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chronological | 111231 | 15.74% | 0.1752 | 18.21% | 67.25% | 0.2866 |
| Unseen repositories | 29540 | 15.71% | 0.1807 | 19.05% | 66.06% | 0.2957 |

At scores >= 0.2115301964, every PR run triggered an alert and every push
went unflagged in both partitions. Chronological alerts included 52,883 false
alarms while 5,733 failed pushes went undetected. F1 ignores true negatives
and assigns no explicit cost to interrupting developers. Within each trigger,
AP fell below its failure rate in both partitions. Keep this baseline offline.

The [aggregate report](ghalogs-evaluation.json) includes trapezoidal PR area
separately from AP. Calibration groups scores in tenths and omits empty bins.
Mean scores exceeded observed rates by 3.80 and 3.61 percentage points respectively.
Equal weighting of workflows gives mean Brier losses of 0.1363 and 0.1341.
These include sparse workflows and cannot establish reliability for a given project.

Each coefficient changes log odds per unit with other inputs fixed.
The PR coefficient of 0.402 corresponds to about 1.49 times the estimated odds
of failure versus a push at the same time. This association may reflect which jobs
projects run. It cannot establish causation. Interpret sine/cosine pairs together
as periodic effects. Before reconsidering alerts, collect pre-run workflow history
and change evidence and validate on a new time window.

## M2.4 offline baseline

See the [model card](../docs/model-card.md) for the reviewed JSON artifact,
local replay, parity checks and limitations. This version is for offline research only.

## Privacy and attribution

The source metadata includes personal data, nested commit information
and log-derived summaries. Keep the raw archive and partial downloads local.
Do not share or commit them. The audit exports no account identifiers, raw
IDs, SHAs, branch names, messages, paths, logs or free-text examples. It
excludes execution duration, current results and log summaries as predictors.
The aggregate audit uses identifiers only in memory. M2.1 additionally
stores local pseudonyms for split verification. Never publish the CSVs.

Source credit goes to Florent Moriconi, Thomas Durieux, Jean-Rémi Falleri,
Aurélien Francillon and Raphaël Troncy, [GHALogs, MSR 2025](https://github.com/D2KLab/gha-dataset).
See the [collection paper](https://www.eurecom.fr/publication/8240/download/sec-publi-8240.pdf)
and [Zenodo record](https://zenodo.org/records/10154920). Source data and
the accompanying derived aggregate reports including validation metrics are under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
DeployGuard filtered, deduplicated and aggregated the run metadata.
No endorsement by the authors is implied.
