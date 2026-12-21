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

## External source screening

Reviewed publication and registry metadata on 2026-12-22 IST. No bulk files,
source trees, logs or individual examples were downloaded. Published counts
describe source populations. Eligible class distributions remain unverified.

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
