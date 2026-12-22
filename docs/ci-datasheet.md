# CI failure prediction data review · M1

**Decision on 2026-12-22 IST — defer training.** Keep the deterministic
dashboard. Four observations from one smoke workflow have no failures and
no proven pre-execution issue time. External records do not establish the
same observation boundary. No model, accuracy estimate or outage claim follows.

## Decision and target

Use the [v1 contract](ci-prediction.md) to help a developer prioritize review
while CI is queued. One observation represents an authorized first attempt
on a push or pull request. Key by workspace, repository, run and attempt.
Verify workflow ID and exact SHA before assigning a label. Among completed
binary outcomes, FAILURE is 1 and SUCCESS is 0. Exclude other conclusions
including timeouts and cancellations. Keep unresolved outcomes pending until
the dataset freeze, then exclude and count them. Quarantine identity conflicts.
A successful retry never changes a first-attempt failure.

T is the accepted signed request receipt time. Freeze request facts at T.
Other evidence must have been durably visible strictly before T. Exclude
current outcomes, checks, durations, logs, later imports and later edits.
Record issuance separately. Require T ≤ issue time < verified execution start
and exclude ambiguous ordering. The current system records no prediction issue time.

## Local sample at the audit freeze

The read-only audit ran at 2026-12-21 18:51:52.580 UTC against migration 13
and code at 340a0c27. It counted all retained v1 observations for the one
controlled public DeployGuard repository. Cutoffs span 18:26:53.006 to
18:44:01.566 UTC on December 21. Four distinct head SHAs, one workflow.
The repository is a convenience sample of development smoke runs. It cannot
represent production CI or support a repository holdout.

| Trigger | Snapshots | Provisional successes | Failures | Evidence |
| --- | ---: | ---: | ---: | --- |
| Push | 3 | 3 | 0 | Unavailable |
| Pull request | 1 | 1 | 0 | Partial |
| Total | 4 | 4 | 0 | No complete cases |

No unmatched, conflicting, pending or nonbinary rows were observed. These
are diagnostic joins to mutable WorkflowRun rows by repository, run, attempt
and SHA. WorkflowRun lacks a stable workflow ID for independent verification.
There is no immutable label ledger. **Zero records qualify for prospective
evaluation.** Even a classifier that always says success would match every
observed outcome. It would teach us nothing about detecting failures.

- Additions, deletions, churn and changed file count were available for one
  of four observations. All four lacked CI, dependency, test and config flags
  and both historical features. Preserve unknowns separately from zero.
- Every provider run-start timestamp preceded its cutoff by 5.908–7.566
  seconds. The timestamp comes from run_started_at. It cannot establish
  when the first job began. The database comparison uses the stored UTC
  values directly. Do not backdate requests or silently switch to job start.
- Before M2, measure lead time for an earlier authorized change event, or
  explicitly redesign and version the prediction question. Validate run
  association, timestamp precision and clock ordering before collecting labels.
  Preserve the existing review records as retrospective evidence.

### Repeat the audit

From the repository root with the local development database available, run

```powershell
pnpm --filter web exec node scripts/audit-ci-cohort.mjs
```

The operator script requires a single active public smoke repository on
127.0.0.1 port 5433. It runs [aggregate SQL](ci-cohort.sql) in a repeatable-read,
read-only transaction. The first row contains totals. Subsequent rows break
them down by trigger and coverage. Do not sum both. Counts can change with
new pushes, retention and sync. This is a dated aggregate, not a frozen
row-level export.

## M1.1 timing validation

On December 22, 2026 IST, after the M1 push at abd564ae, five retained
snapshots matched completed first attempts of the controlled smoke workflow.
The additional push accounts for the difference from the original four.
Run this read-only operator check from the root:

```powershell
pnpm --filter web exec node --conditions=react-server --import tsx scripts/audit-ci-timing.ts
```

The script reads at most 20 recent v1 snapshots from one active public
binding in a local read-only transaction. It closes the transaction before
calling GitHub's public [run attempt](https://docs.github.com/en/rest/actions/workflow-runs#get-a-workflow-run-attempt)
and [attempt jobs](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run-attempt)
endpoints without credentials. Network errors stop the report. Identity
mismatches, incomplete job pages, more than 100 jobs, duplicate jobs and
inconsistent job starts disqualify the sample. Step timing is unknown if any
job lacks a recorded step start. Only aggregate values are printed.

Each interval is the second timestamp minus the first. A positive value
means the first event was observed earlier. Ties provide no lead.

| Interval | Positive / observed | Minimum ms | Maximum ms |
| --- | ---: | ---: | ---: |
| Request cutoff to run start | 0 / 5 | -7566 | -5089 |
| Request cutoff to earliest job start | 4 / 5 | -566 | 9092 |
| Request cutoff to earliest recorded step | 5 / 5 | 434 | 10092 |
| Linked PR receipt to request cutoff | 1 / 1 | 1820 | 1820 |
| Linked PR receipt to run start | 0 / 1 | -4536 | -4536 |
| Linked PR receipt to earliest job start | 1 / 1 | 2464 | 2464 |

The only linked PR had partial change totals. Its request cutoff preceded
the first job by 644 ms. The four pushes lacked change evidence. Only
retained evidence receipts for opened, reopened or synchronized PRs with
the same installation and matching revisions qualify. The receipt time is
a database transaction timestamp, not proof of commit or feature readiness.
Direct [push notifications](https://docs.github.com/en/webhooks/webhook-events-and-payloads#push)
require Contents read access and are outside current intake. A push-triggered
workflow request does not provide the original push receipt time.

**Decision — preserve v1 and defer training.** Whole-second provider
timestamps, different clocks, queue variability and receipt latency limit
these comparisons. A positive interval is an observed gap, not guaranteed
compute time. No prediction was issued. First-step timing can miss runner
setup and cannot retroactively establish pre-run eligibility. Never feed
these post-run measurements into the feature extractor.

## M1.2 shadow timing v1

The controlled public DeployGuard binding participates automatically.
The experiment measures readiness of the existing deterministic assessment
relative to the first job. It has no effect on GitHub Actions, publishes no
prediction and leaves the v1 run-start contract unchanged.

1. The authorized webhook transaction freezes features at the request cutoff,
   evaluates the rules and commits both records. Their createdAt fields use
   the cutoff and cannot measure processing latency.
2. A separate statement reads the committed result and records ShadowDecision
   with the database clock. Its readyAt is a conservative observation of
   availability. This includes commit and query latency. It does not measure
   the exact commit instant, browser delivery or ML inference latency.
3. After normal ingestion succeeds, a worker seeing a completed first attempt
   uses the existing repository reader for the attempt's jobs. It checks the
   repository, trigger, workflow, attempt, SHA and complete job list as in M1.1.
   It rechecks the binding before storing firstJobAt and the provider conclusion
   in ShadowOutcome. No logs, steps or raw responses are persisted. Existing
   records are immutable and repository deletion cascades.
4. A repeated delivery cannot move readiness or replace an outcome. The
   diagnostic writes are best effort. Failure after commit may leave the
   marker absent or the outcome pending. A later completion receipt can
   retry outcome collection. There is no retrospective readiness backfill.

Read the latest 100 scoped v1 snapshots locally without calling GitHub.

```powershell
pnpm --filter web exec node --conditions=react-server --import tsx scripts/audit-ci-timing.ts --shadow
```

Lead in milliseconds equals firstJobAt minus readyAt. The report separates
leads above one second, lags above one second and the inclusive band between
them. The band is descriptive. It cannot establish clock synchronization.
The unmarked count includes earlier snapshots. Pending means a decision lacks
a verified outcome. Inconsistent time order is excluded. Nonbinary outcomes
contribute to timing only. Keep assessments with unknown severity in timing
counts even though they may have no actionable features. Do not infer
classifier performance or use these measurements as pre-run features.

## M1.3 prospective coverage

Migration 15 starts a new collection window. The [intake rules](ci-prediction.md#m13-prospective-evidence)
keep exact-revision file summaries and verified first-attempt history.
The cohort audit now counts fully classified changes and rows with every
v1 feature known. These counts describe input availability, independent of
the timing and label checks required for evaluation.

On December 22, 2026 IST, [draft PR 2](https://github.com/aryansingh0312/deploy-guard/pull/2)
exercised the same head and base twice. Both runs succeeded.

| Event | Evidence at cutoff | Prior binary attempts | Rule result | Shadow lead |
| --- | --- | ---: | --- | ---: |
| Open | Partial, file summary recorded 3.892 s later | Unknown | Incomplete evidence | 1.480 s |
| Reopen | Complete, workflow file touched | 1 success | Medium review priority | 1.732 s |

Before the M1.3 push, one of nine snapshots had all features available.
Two PR snapshots had partial evidence and six pushes lacked file evidence.
The reopened run deliberately reused the same change. These two runs must
stay together in any split. This experiment establishes revision reuse and
cutoff isolation only. It does not establish first-open coverage, independent
samples, a useful failure rate or model performance. Training remains deferred.

## M1.4 GHALogs retrospective audit

**Decision on December 22, 2026 IST.** Use this sample only for a separately
named retrospective experiment. Keep DeployGuard's live snapshots and
evaluation separate. No model was trained and no production cutoff was
inferred from GitHub timestamps.

The [local Python audit](../datasets/README.md) verified the 1,063,390,519-byte
metadata archive for [Zenodo record 10154920](https://zenodo.org/records/10154920).
See the [aggregate report](../datasets/ghalogs-summary.json) for the pinned
checksum and counts. The archive has 580,641 JSON lines. The authors'
published estimate of 513,000 runs uses a different unit from raw lines.
The precise reason for the discrepancy is unverified. The screened creation
dates span June 30 to November 14, 2023 UTC, despite the October collection
date in registry metadata. Use row dates for chronology.

| Screening outcome | Count |
| --- | ---: |
| Rerun rows | 15,385 |
| Additional rows for already seen first attempts | 16,657 |
| Conflicting first-attempt identities excluded entirely | 165 |
| Other event types | 186,189 |
| Nonbinary or incomplete outcomes | 3,332 |
| Retained retrospective first attempts | 358,913 |
| Total input lines | 580,641 |

| Trigger | Success | Failure | Failure share |
| --- | ---: | ---: | ---: |
| Push | 159,960 | 25,389 | 13.70% |
| Pull request | 138,941 | 34,623 | 19.95% |
| Combined | 298,901 | 60,012 | 16.72% |

The sample covers 23,730 repositories and 77,262 repository/workflow pairs.
12,674 repositories have both labels. Among 194,863 repository/SHA groups,
235,716 rows share their change with another retained record. A random row
split could put the same change on both sides of evaluation. Group related
changes and purge temporal boundary overlaps before fitting anything.

**Feature compatibility.** All retained rows contained run_started_at.
121,435 had nonempty pull_requests metadata. Neither proves what was
available when a decision could have been issued. None supplied nonempty
metadata keys named received_at, additions, deletions, changed_files, files,
prior_runs or failure_rate. Preserve missingness. Do not substitute log
insights, job results, final durations or updated_at for those features.

The [authors' collection method](https://www.eurecom.fr/publication/8240/download/sec-publi-8240.pdf)
samples recent runs and filters by log availability and size. In the archive,
72,468 of 77,262 workflow groups have five or fewer retained observations.
Some have more, up to 20. Reconstructed history would be sparse and
selectively sampled. These percentages describe this archive only.

For M2.1, prepare a minimal event and creation-time research table,
keeping IDs only for joins, grouping and holdouts. Treat creation as a
retrospective reference point. Compare against training prevalence and
event-only baselines before deciding whether richer research is justified.
Never infer a live deploy-risk probability from this cohort.

Derived counts credit Moriconi, Durieux, Falleri, Francillon and Troncy.
Filtering and aggregation by DeployGuard. The derived data is shared under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

## M2.1 retrospective preparation · December 22, 2026 IST

The new extraction matched every M1.4 aggregate. The [split manifest](../datasets/ghalogs-splits.json)
records exact creation ranges, exclusions and file digests. Follow the
[reproduction instructions](../datasets/README.md) to rebuild local data.

| Partition | UTC creation window in 2023 | Rows | Failures | Failure share |
| --- | --- | ---: | ---: | ---: |
| Train | June 30 to September 30 | 89,369 | 16,639 | 18.62% |
| Validation | October | 64,912 | 10,388 | 16.00% |
| Chronological test | November 1–14 | 111,231 | 17,506 | 15.74% |
| Unseen repository test | November 1–14 | 29,540 | 4,641 | 15.71% |

Of 358,913 screened attempts, 41,395 earlier records belonged to reserved
repositories, 96 failed update-time checks and 22,370 belonged to linked
groups crossing split boundaries. The remaining 295,052 rows have both
event and UTC calendar inputs. Every split contains both labels.

The chronological test includes naturally new projects. Only 3,506 of its
10,096 repositories also appear in training. The separate holdout excludes
all 2,559 of its repositories from the other three sets. Temporal variation
and project mix can both affect prevalence. Measure validation performance
before using either test partition. No test predictions have been made.

Only trigger and cyclical UTC hour and weekday are allowed as features.
The current result supplies the target only. No feature depends on a fitted
statistic. Missing associations, selective sampling and the update-time
proxy still limit this retrospective study. This evidence cannot validate
the live assessment pipeline.

## External source screening

Initial screening used publication and registry metadata. M1.4 subsequently
downloaded only the GHALogs run metadata. The separate log archive and
repository archive were excluded. Other candidates remain unverified at row level.

| Candidate and access | Evidence and limitations | Decision |
| --- | --- | --- |
| Faruna and Sanusi, [Mendeley v1](https://data.mendeley.com/datasets/mggwn7rj9f/1), June 2026. Page lists CC BY 4.0 and describes educational and research use. File listing could not be confirmed. | The authors report 303,079 combined records covering 2016–2026. They join GitHub Actions runs to commits and append TravisTorrent. A SHA join may select only recoverable commits. Provider separation, explicit attempt identity and as-of visibility require verification. | Hold. Check file terms, source flags and history construction before any reuse. |
| Moriconi et al., [GHALogs](https://doi.org/10.5281/zenodo.10154920), October 2023 collection. [Registry](https://api.datacite.org/dois/10.5281/zenodo.10154920) lists CC BY-SA 4.0. [Authors' metadata instructions](https://github.com/D2KLab/gha-dataset). | About 513,000 runs. [Sampling method](https://www.eurecom.fr/publication/8240/download/sec-publi-8240.pdf) favors active, popular projects and selected completed outcomes including timeouts. No verified DeployGuard receipt times or complete first-attempt coverage. | Strongest lead for a separate retrospective metadata experiment. Exclude logs. Review attribution and share-alike obligations before redistribution. |
| Beller, Gousios and Zaidman, [TravisTorrent archive](https://testroots.github.io/travistorrent/page_access), [Figshare v1](https://doi.org/10.6084/m9.figshare.19314170.v1), March 2022 deposit. [DataCite](https://api.datacite.org/dois/10.6084/m9.figshare.19314170.v1) lists CC BY 4.0. [Figshare API](https://api.figshare.com/v2/articles/19314170) returned an empty license field. | Historical Travis CI builds, commits and log-derived metrics. The original [handoff DOI](https://api.datacite.org/dois/10.5281/zenodo.1254890) identifies an Arctic disaster-risk presentation. | Reject for this target. Confirm terms before any other reuse. |
| [UniLoc](https://sites.google.com/view/uniloc) links a SQL dump. Collection dates and reuse license unconfirmed. | 700 failure and repair cases linked to TravisTorrent. Sampling on failures and subsequent fixes cannot estimate population failure risk. | Reject. No reuse without clear permission. |
| Cardoen et al., [GitHub Actions workflow histories](https://zenodo.org/records/20340547), May 2026 release, [CC BY 4.0 registry](https://api.datacite.org/dois/10.5281/zenodo.20340547). | Workflow file revisions and project metadata do not establish first-attempt outcomes or request-time visibility. | Possible contextual evidence only. |

## Evaluation and privacy gates

1. Obtain authorized examples with both classes, multiple repositories,
   verified attempt identities, immutable outcome provenance and meaningful
   feature coverage. Report counts, exclusions and missingness by trigger,
   workflow and repository before splitting. Do not generate artificial
   failures to inflate predictive performance.
2. Freeze a versioned manifest with source versions, collection windows,
   permitted use, feature and label definitions, split IDs and seed. Use
   chronological training, validation and final test windows plus a separate
   unseen-repository evaluation. Keep related SHAs, PRs and attempts together.
   Purge boundary overlaps and require training labels available by each split.
3. Fit preprocessing only on training data. Compare a training prevalence
   baseline with logistic regression. Choose a review threshold on validation
   using missed failures versus unnecessary reviews. Report prevalence,
   confusion counts, precision, recall, F1, PR-AUC and Brier score on untouched
   test data. Report undefined metrics explicitly when a class is absent.
4. Restrict collection to authorized metadata. Keep raw logs, patches, author
   identities, commit messages, credentials and private identifiers out of
   public artifacts. Keep private data isolated by workspace. Obtain approval
   and review source licensing, retention and deletion before exporting rows.
   No private information was sent to dataset providers.
