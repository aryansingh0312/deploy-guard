# CI prediction contract v1

When GitHub requests a workflow for a push or pull request, should a developer
prioritize reviewing this change while CI is pending? The target is the chance
that the first attempt ends in FAILURE among attempts ending in FAILURE or
SUCCESS. It says nothing about production outages. Track excluded outcomes
alongside coverage so users can judge how representative this target is.

DeployGuard records eligible observations and deterministic review findings.
It tracks CI outcomes and prediction check availability. Live probability
scoring remains disabled. See the [evaluation and release criteria](ml-evaluation.md).

## Prediction attempt storage (N3)

The server-only prediction DAL accepts a validated result from the internal ML
client. It requires assessment:create for writes and assessment:read for reads.
Only trusted server code may supply results. The worker uses the same validated
result mapping with its own delivery-based authorization.

Each immutable FeatureSnapshot owns zero or more Prediction rows. The snapshot
provides schemaVersion, cutoff and the exact evidence. Its GitHub run attempt
stays at 1. The separate evaluationAttempt starts at 1 and identifies one
logical inference attempt. Reuse that number on redelivery. Increment it for a
deliberate retry. The highest number determines the latest result even if
responses arrive out of order.

One parameterized INSERT selects the snapshot through its workspace-scoped
repository. The database primary key resolves concurrent writes. A duplicate
or out-of-scope ID returns inserted=false. The first result stays intact.
This prevents duplicate records. Future workers must handle request scheduling
separately and recheck eligibility before publishing any result.

UNAVAILABLE records an explicit service decision. ERROR records a bounded
client failure reason. Neither carries a score, threshold or model version.
PostgreSQL rejects these fields until live scoring receives a separate review
and migration. recordedAt measures persistence time. It cannot prove that a
prediction preceded a job. Direct updates and deletes are blocked, while
repository deletion cascades to associated attempts.

## Webhook worker eligibility (N4)

Intake commits the snapshot and rule assessment together. The existing worker
refreshes the GitHub attempt and commits history and delivery status first.
Only the original requested delivery can trigger the optional ML check.
Require GitHub to report a queued first attempt, null conclusion and explicit
null start time. Missing or ambiguous evidence skips evaluation. This conservative
rule can exclude short runs or providers that populate start times early.

Before sending, before retrying and on each insert, require the processed receipt,
active installation, workspace, repository, run, workflow, revision and trigger
to match. Reject known later transitions or reruns. The API receives only the
snapshot version, trigger, run attempt and cutoff. Never send outcome data.
Commit an unavailable or error reason only while still eligible. Local checks
cannot establish real-time provider state or justify a live prediction.

With both ML settings blank, an eligible check records not_configured locally.
Timeouts, connection failures and server errors without Retry-After get one
retry after 250 ms. Other responses stop immediately. Each request has a
four-second deadline. This can delay the worker's next delivery, but the ML
call holds no database locks and cannot undo sync or consume webhook retries.
This is best effort. A crash after committing history can leave a snapshot
without an evaluation or a second attempt. No backfill runs on redelivery.
Treat missing rows as absence of evidence.

## One observation per workflow run

1. Accept only a verified, authorized GitHub workflow_run event with action
   requested, explicit run_attempt 1 and trigger push or pull_request.
   Require an active installation bound to the workspace and repository.
   Require a queued run with no conclusion, stable workflow ID, run ID and
   exact run head SHA. Keep provider IDs as strings.
2. Set cutoff T to the first accepted request's server-recorded receivedAt
   in UTC. Freeze the validated request facts at intake. Key the observation
   by workspace, repository, GitHub run ID and attempt. A duplicate delivery,
   even under another delivery ID, cannot move T. A new run on the same SHA
   is a distinct observation. Keep related changes together in evaluation.
3. Reject late requests if start or completion is already known. Before
   publishing, recheck access and require fresh evidence the exact attempt
   is still queued. Suppress stale or unverifiable predictions. Record the
   issue time separately. For evaluation require a trustworthy execution
   start strictly after issue time. Exclude ties, missing proof and conflicting
   timestamps. A queued check alone cannot rule out a race.

## What the feature reader can see

Pass only allowlisted identity and change context from the request plus
authorized, immutable evidence already available strictly before T. Status
checks gate eligibility and never enter the feature vector.

- For change metadata require the exact base and head revisions and a
  verified association with this run. A PR branch tip can differ from the
  tested merge commit. Never substitute the latest PR or infer a match by
  branch name. Mark missing or partial evidence explicitly.
- For workflow history use other first attempts in the same workspace,
  repository and workflow ID with a binary result both finalized and
  durably visible before T. Count failures divided by eligible results.
  With no eligible results report zero observations and an unknown rate.
  Exclude the entire target run. Provider timestamps alone cannot establish
  local visibility. Omit evidence with uncertain ordering.
- Never read the target's jobs, logs, check results, duration, conclusion
  or later edits as features. Completed checks belong in a separate
  release review. A worker may compute later from frozen inputs only.

## Label after the observation is sealed

Join the matching attempt by the full observation key and verify workflow
and SHA. Quarantine identity conflicts. Only the label writer sees outcomes.

| Attempt 1 state | Label |
| --- | --- |
| COMPLETED with FAILURE | 1 |
| COMPLETED with SUCCESS | 0 |
| COMPLETED with CANCELLED, SKIPPED, TIMED_OUT, ACTION_REQUIRED, NEUTRAL, OTHER or missing conclusion | Exclude from binary evaluation |
| QUEUED, IN_PROGRESS or UNKNOWN | Pending, exclude if unresolved at dataset freeze |

Never replace a first attempt with a rerun. The dashboard's retrospective
success rate uses a different denominator. Version any change to this target.

## Acceptance examples

Assume T is 10:00 UTC and the prediction is issued at 10:01 before a
verified 10:02 start, except where stated.

| Evidence | Expected result |
| --- | --- |
| Prior success visible at 09:59, prior failure first imported at 10:03 | History count 1, failure rate 0 |
| Only prior result becomes visible exactly at 10:00 | History count 0, rate unknown |
| PR diff first fetched at 10:01 | Missing at cutoff |
| Attempt 1 fails and attempt 2 succeeds | One observation labeled 1 |
| Completion arrives before requested | No pre-run observation |
| Execution started at 10:01 | Exclude from pre-run evaluation |

## L5 snapshot persistence

The webhook route verifies the signature and the DAL locks the authorized
repository. Ordinary ingestion still accepts events missing prediction facts.
Only a queued first request with explicit null conclusion, workflow ID,
supported trigger and head SHA qualifies. A previous run receipt or known
start/completion suppresses capture. No network requests occur under the lock.
If manual sync has already imported a newer queued version, intake retains
the older receipt as STALE and skips the snapshot. The freshness check must
precede the snapshot write because a successful early return commits the
transaction.

Signed PR receipts optionally retain base/head SHAs and three change counts.
For a single linked PR with matching tested SHA, intake reads a committed
receipt for the same installation, local repository, PR ID, number and exact
revisions. It samples the database clock after that read for the accepted
request's receivedAt and cutoff. This ordering establishes visibility even
when a receipt's timestamp predates its commit. Equal timestamps are excluded.
The PR receipt timestamp alone cannot prove visibility for historical replay.

The request receipt, FeatureSnapshot and RiskAssessment commit together.
The local repository scopes the run key to its workspace. A unique key and
repository lock prevent a second attempt-one snapshot across delivery IDs.
Database triggers reject direct updates and deletes. Repository deletion
cascades. Receipt expiry leaves the snapshots and provenance UUIDs intact.
Findings are an array generated by assessPreRun, with feature keys relative
to the linked snapshot. Validate stored findings before future UI use.

PR totals alone provide partial coverage. Pushes and unmatched merge SHAs
yield unknown change features. No manual backfill, live scoring or issue
time is implied. A delayed request can still arrive before the start notification,
so publication must separately recheck eligibility and execution time.

## Collecting PR change evidence

The server-only collectPullChanges(workspaceId, pullRequestId) service
requires repository connection permission and a synced PR. It checks access
again after GitHub responds. It makes no database writes and has no public
route. Push-only evidence remains unavailable.

The reader checks the stored PR identity and head, reads at most three
100-file pages and compares both revisions and totals before and after.
These checks detect ordinary changes during pagination but cannot guarantee
an atomic GitHub snapshot. Treat paths as untrusted strings. Never open them
on disk. Patch presence proves neither completeness nor file type.

- complete means the file list and counts reconcile, even if patches are absent.
- partial means the limit was reached or GitHub returned fewer files than
  expected. Additions and deletions at the top level cover the whole PR.
  Never infer the absence of a file category from a partial list.
- unavailable means no usable evidence. A revision mismatch requires a
  fresh sync or a new observation. Authorization failures can throw.

observedAt records collection time only. Calling this service after T
cannot supply historical pre-run features for that request.

## M1.3 prospective evidence

On opened, reopened, synchronized and ready-for-review PRs the worker uses
its leased receipt and repository-scoped reader. The signed PR must supply
base and head revisions and counts. The worker checks the fetched identity,
both revisions and totals, and applies the same category rules as the v1
extractor. It stores PullEvidence with tri-state flags and counts only.
File paths, source, patches and raw responses stay out of this table.
Failed optional reads leave ordinary PR history available. A new PR event
can collect evidence later.

Intake requires the signed workflow association, exact PR ID, number, base
and tested head, repository, installation and feature version. Prefer
complete evidence, then the latest matching record. Conflicting counts
yield unknown change features. Without eligible file evidence the original
signed totals fallback still applies. The evidence delivery UUID identifies
the source even if the temporary receipt expires.

WorkflowEvidence records the first verified binary completion of attempt
one per repository and run, using the attempt API for push and PR events.
The worker checks repository and attempt identity and stores the stable
workflow ID. At intake the database aggregates all such prior rows for the
same installation, repository and workflow. A known terminal target
suppresses capture. No observed history means unknown volume and rate.
This is observed history since migration 15, with no completeness claim
about earlier or missed runs. The rate is descriptive and does not affect
rule severity.

The worker locks the repository when saving history and evidence. Intake
holds that same lock before choosing T. Only committed records with
recordedAt strictly before T qualify. The lock and fresh database read
matter because a write timestamp alone cannot establish visibility.
Neither later imports nor worker retries rewrite a sealed snapshot.

## Feature schema v1

The server-only extractFeatures function in apps/web/lib/ci/features.ts
accepts typed, authorized evidence in memory. It performs no I/O. The
caller must validate external data, verify the PR association and supply
durable visibility times from immutable records. Never use the time of
extraction as a substitute. The current mutable tables cannot do this.

| Field | Meaning |
| --- | --- |
| schemaVersion | 1. Increment when changing feature semantics or path rules. |
| coverage | complete, partial or unavailable PR file evidence |
| filesChanged, additions, deletions | Whole PR totals, including when the file list is partial |
| churn | Additions plus deletions, null if unknown or outside safe integer range |
| tests, ci, config, dependencies | Path matches, including removed files and both sides of renames |
| priorRuns | Unique eligible first attempts in the supplied workflow history |
| failureRate | Failures divided by priorRuns, in [0, 1] |

Path matches are heuristics. Examples include tests/ and *.spec.ts,
direct GitHub Actions workflow YAML files, next.config.ts and pnpm-lock.yaml.
A false value means no matching path in a complete list. A partial list
can prove a match only. No file paths or patch text enter the output.

Supply null history when coverage is unknown. Supply an empty array only
for a known empty history. The former yields null volume and the latter
zero. Both yield a null rate. Use all eligible supplied history without a
rolling window. Conflicting eligible records for one run exclude that run.
The caller must omit target results before extraction. The run ID check
also rejects accidental self-inclusion.

## Pre-run review rules v1

Pass the trusted output of extractFeatures to assessPreRun in
apps/web/lib/ci/rules.ts. Each finding references keys in that same feature
object. Preserve the feature snapshot alongside the assessment for replay.
The function expects typed internal data. Validate stored JSON before reuse.

| Stable ID | Condition | Severity |
| --- | --- | --- |
| CI_WORKFLOW_CHANGED | ci is true | medium |
| DEPENDENCY_FILE_CHANGED | dependencies is true | medium |
| LARGE_CHURN | churn is at least 500 lines | medium |
| INCOMPLETE_EVIDENCE | coverage is incomplete or a rule input is null | unknown |

Findings appear in table order. Any medium finding sets the review priority
to medium, even when an evidence gap is also reported. An evidence gap alone
yields unknown. Low means complete rule inputs with no match. It gives no
assurance that CI will pass. Multiple matches do not increase severity.

The 500-line threshold is an initial review heuristic with no empirical
calibration. Version changes to thresholds, conditions or aggregation.
Historical rates do not contribute to v1 severity. Completed checks belong
only in a future release review. This stage emits no probability or score.

## Reading assessments

Open `/dashboard/assessments` with assessment read permission. The server
selects the current workspace from the session. Repository and severity
filters narrow that scope. Pages contain up to five observations ordered
by cutoff, with snapshot ID breaking ties. Run and commit links search
CI History within the same repository. A run may still be waiting for import.

Each card shows the original cutoff in UTC. A dash marks an unknown count.
Expand **Review actions** for evidence and suggested checks. On read, the
server validates v1 inputs, replays the v1 rules and compares the result
with the saved severity and findings. Unsupported versions or mismatches
leave the run reference visible and withhold unverified advice. Preserve
the v1 evaluator when introducing new rule versions so historical reports
remain readable.

## ML status on assessment cards (N5)

The workspace-scoped assessment query selects the highest evaluationAttempt
on each page's snapshots. Cards show the ML attempt number and UTC recording
time separately from the original cutoff. No service call runs during rendering.

- **No attempt recorded** means this snapshot has no saved check. Older
  snapshots and runs that started too quickly can show this state.
- **Unavailable** means the service declined to score the request.
- **Check failed** means configuration, input validation, transport or response
  validation prevented a usable result.

Only reviewed messages reach the card. None of these states supplies a
probability or changes the rule severity, filters or review actions.
