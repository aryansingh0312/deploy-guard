# Failure investigation

O1 reads one stored GitHub Actions attempt and produces a limited, deterministic
report. This is retrospective. It does not modify the pre-run assessment or ML
prediction. No endpoint, browser page, provider call or persisted investigation
is introduced here.

## Request and authorization

Call the server-only [investigation DAL](../apps/web/lib/dal/investigations.ts)
with a repository's internal CUID, the decimal GitHub run ID as a string and
a positive integer attempt. A rerun can succeed after a failure. Never select
the latest attempt implicitly.

1. Resolve the signed-in user's current workspace and require repository:read.
2. Validate the strict selection. Reject extra fields including workspace,
   role, credentials, URLs and inline evidence.
3. Select the exact run under that workspace's repository. Only COMPLETED
   rows with FAILURE or TIMED_OUT qualify. Missing, foreign and ineligible
   rows all produce the same unavailable response.
4. Build the evidence reference from the local WorkflowRun primary key.
   Keep missing timestamps null. A citation identifies evidence within this
   authorized response. It never grants permission to read another record.

The result is invalid_selection, unavailable or limited. Authentication and
permission failures use the existing session and DAL guards. Infrastructure
errors propagate to the caller. No result is globally cached.

## Evidence and interpretation

| Stored outcome | Category | Supported statement | Next check |
| --- | --- | --- | --- |
| FAILURE | unknown | The attempt failed | Inspect the first failed job |
| TIMED_OUT | timeout | The attempt timed out | Compare job duration with configured limits |

The [report validator](../apps/web/lib/ci/investigation.ts) binds version,
summary, one finding and one suggested check to the verified outcome. Both
items cite the same run. A valid reference alone cannot justify a claim about
the cause. The validator rejects a different category even with a valid ID.
Plausible causes stay empty, root cause stays unknown and the limitation is
run metadata only. An attempt can have zero timestamps and still have a
recorded conclusion. Never infer duration from the last update.

For example, a timeout alone cannot distinguish slow tests from an unavailable
dependency. Future categories such as test, build, dependency or permissions
require a reviewed evidence rule and a new contract before use.

## Trust boundary

O1 excludes raw text at the database projection. Workflow names, branches,
commits, raw statuses, logs and arbitrary provider strings never enter the
summary. Output uses fixed messages, with no confidence field, executable
commands, model-written links or free text. This is data minimization.
It does not implement general log redaction.

Before adding job or log evidence, require a fresh installation and repository
grant, confirm run and attempt identity, bound bytes and time, and use fixed
GitHub API operations. Treat all free text as untrusted data. Remove credentials
and sensitive content before any retention, logging or provider transmission.
Withhold uncertain content. An embedded instruction cannot authorize tools,
code changes, deployments or retries. Keep reference resolution server-side
and recheck workspace access on every read.

## O2 job and step evidence

Use `getInvestigation` for a local report. The server-only
`collectInvestigation` adds a separate `jobs` field on eligible attempts.
The original v1 report remains limited to the stored run. A failed step
locates a symptom and cannot establish the underlying cause.

Live collection requires the existing repository:connect permission for
GitHub App access. The collector rechecks membership and the active user
installation, obtains a repository-scoped token and verifies the grant.
It checks the selected repository ID, run ID, attempt, commit SHA and
conclusion against the completed GitHub attempt. The second read uses
[GitHub's attempt-specific jobs endpoint](https://docs.github.com/en/rest/actions/workflow-jobs#list-jobs-for-a-workflow-run-attempt).
Each job must match the run and SHA. A supplied run_attempt must also match.
When omitted, attempt identity comes from the fixed endpoint.

Both evidence reads use the existing ten-second per-request timeout and no
redirects or retries. The attempt response is capped at 256 KiB and the jobs
response at 1 MiB, enforced while streaming. Inspect one page of at most 100
jobs and at most 100 steps per job. Retain only failure and timeout facts,
UTC timestamps when available, job IDs and step numbers in memory.
Job citations use `job:<run>:<attempt>:<job>` and step citations append
`:step:<number>`. Resolve these only within the authorized investigation.
No provider names, URLs or logs enter the returned evidence.

| Jobs status | Meaning |
| --- | --- |
| complete | All listed jobs fit on one page and every failed job has a failed step |
| partial | More jobs exist, a failed step is missing, or no failing job was identified |
| unavailable | No active installation, empty page, provider error, oversized response or inconsistent evidence |

After collection the DAL checks the local binding, membership and exact run
again. An access change discards the result. A provider failure with unchanged
local access preserves the stored report. No job evidence is persisted.

## O3 opt-in log evidence

Call the server-only `collectInvestigationWithLogs` with the same strict O1
selection. Existing O1 and O2 callers never request logs. After O2 authorization
and verification, use only the first failed or timed-out job in provider order.
This choice limits exposure and latency. Other jobs may contain relevant
evidence. Recheck local access before retrieval and again before returning.

The [job log API](https://docs.github.com/en/rest/actions/workflow-jobs#download-job-logs-for-a-workflow-run)
returns a temporary download location. Send installation credentials only to
the repository endpoint on api.github.com. Validate the single redirect and
use a separate HTTPS request without credentials or automatic redirects.
The destination policy accepts results-receiver.actions.githubusercontent.com,
pipelines.actions.githubusercontent.com and numbered productionresultssa
accounts on blob.core.windows.net. This is a deliberately narrow local policy.
Other legitimate storage hosts may be rejected. Never log signed URLs.

The two log requests share a ten-second deadline. Discard responses over
512 KiB, incomplete bodies, invalid UTF-8, NUL bytes and compressed data.
Inspect up to 10,000 physical lines, skipping lines over 4,096 UTF-16 code
units. Return at most 12 signals. A line reference counts from 1 and extends
the job citation, for example `job:1234:2:67:line:9`.

| Log status | Meaning |
| --- | --- |
| scanned | The scan finished. An empty signal list means no recognized match. |
| partial | Line count, line length or signal limits prevented full inspection. |
| unavailable | No eligible job, denied access, expired link, failed download or unsupported response. |

The scanner discards suspect lines and environment or private key blocks.
The stronger safeguard is the output shape. Only fixed codes and line
numbers can leave the scanner. No raw or redacted excerpts, filenames,
commands or URLs enter the report. Signals cover TypeScript diagnostics,
failed tests, dependency resolution, access denial and nonzero process exits.
Patterns can miss real errors or match fabricated text. They cannot establish
a cause or authorize an action. This is unsuitable as a general text sanitizer.
Raw bytes exist transiently in memory. No log storage, model calls or UI
changes are part of this step.

## O4 deterministic analysis

Call the server-only [investigateFailure](../apps/web/lib/services/investigation.service.ts)
with the same strict O1 input. It runs the authorized O3 collector once, passes
through invalid or unavailable selections, and replaces the run-only summary
with a version 2 deterministic report. The returned status remains limited.
The response retains the run, jobs and filtered signals next to the report
so citations resolve against the exact attempt, including available timestamps.

The [analyzer](../apps/web/lib/ci/failure-analysis.ts) applies these rules in order.

1. A GitHub timeout on the run, a failed job or a failed step takes precedence.
   Cite the first verified timeout in traversal order.
2. Keep each specific diagnostic category once, in physical log order. Cite
   the job and first matching line. Repetition does not increase confidence.
3. A nonzero exit alone gives an unknown category. Missing logs, unmatched
   lines and incomplete coverage have explicit limitations. No signal proves
   a cause, so plausible causes stay empty and root cause remains unknown.

The primary category selects which check to show first. All findings have
reviewed observations and matching cited checks. Log lines belong to a job.
The separate location list identifies up to five failed jobs and five failed
steps per job without claiming a particular step emitted a diagnostic.
Any truncation is disclosed. For example, a TypeScript signal and a failed
step in the same job can both be cited, but timing alone cannot connect them.

Use `matchesFailureReport` with trusted collected evidence to verify a
candidate deterministic report by replay. This catches changed text, invented
causes and unsupported citations, including real IDs attached to the wrong
claim. Never accept the source evidence from a client. This is an in-memory
report with no provider-generated prose, persistence or UI.

## O5 optional provider assistance

The server supplies an optional [InvestigationProvider](../apps/web/lib/services/investigation-provider.ts)
as the second argument to `investigateFailure`. The first argument is still
the strict O1 selection. Never deserialize a provider, endpoint or credentials
from user input. No live adapter is configured. Tests inject a synthetic provider.

O4 remains the authoritative report. Without a provider, or when O4 returns
unknown, no inference is requested. Otherwise the server projects fixed
categories, limitations, source kinds and available timestamps into JSON.
Aliases such as E1 are stable within that request and resolve to the original
citations on the server. Repository identifiers, local record IDs, URLs, logs,
names and arbitrary diagnostic text stay out of the prompt. Missing times
remain null. A log line never inherits the timestamp of an unrelated step.

The model can prioritize up to three distinct supplied findings or abstain.
Each highlight must cite the exact ordered list of aliases for its category.
One invalid highlight rejects the response. Only reviewed local explanations,
checks and resolved citations reach the caller. The model cannot change the
primary category, invent a cause, supply a confidence score or execute tools.
The caller gets the original report plus an assistance status of validated
or fallback. Fallback reasons exclude provider messages and response bodies.

| Limit | Policy per investigation |
| --- | --- |
| Input | 8,192 UTF-8 bytes and 2,048 provider tokens including message overhead |
| Output | 2,048 UTF-8 bytes and 256 provider tokens |
| Generation | One call, five seconds, no retries or tools |

Implementations must count tokens locally, enforce generation and streaming
limits during transport and honor the abort signal. The caller additionally
checks the completed response and stops waiting at the deadline. A timeout
cannot guarantee that a remote service stopped billing. A live adapter still
needs privacy, pricing, quota and retention review. Mock counts test limit
handling and do not measure any model's actual token use or quality.

## O6 saved investigations

The [saved investigation DAL](../apps/web/lib/dal/saved-investigations.ts)
resolves the current workspace and exact failed or timed-out attempt.
`getSavedInvestigation` requires `repository:read` and uses only PostgreSQL.
`getOrCreateInvestigation` requires `repository:connect` and reuses a finished
report even when evidence was incomplete or assistance fell back. There is
no manual refresh yet. Deleting the workflow attempt cascades to its reports.

The primary key combines the workflow attempt's local ID and report version.
One caller claims the row for three minutes. Other callers can see progress
without holding a transaction open during collection. A later request can
reclaim failed or expired work. The claim ID and expiry guard the final write.
Overlapping external calls remain possible if a worker outlives its lease.

Only structured evidence, the deterministic report, category keys and
bounded status codes survive collection. Raw logs, signed links, prompts
and provider responses stay out of the record. Reads validate the evidence,
recompute the version 2 report and reconstruct highlights from local text.
Inconsistent reports return `unavailable`. Bump the report version when
changing analysis semantics so old results cannot be silently reinterpreted.

## O7 dashboard

Open **Failure investigator** at `/dashboard/investigator` and choose
failures or timeouts. In CI History, **Investigate** opens the selected
completed attempt using its repository ID, GitHub run ID and attempt number.
Opening the page only reads saved data. A Server Action reauthorizes
**Start investigation** and **Retry investigation** through the O6 DAL.
**Check progress** refreshes the read without starting another collection.

The dashboard shows observations, cited job and line numbers where available,
suggested checks and gaps in coverage. A diagnostic does not establish the
root cause. The current action uses deterministic analysis with no live
provider. Reopening the same completed report preserves its original coverage.

## O8 live check, 2026-12-23

The [controlled run](https://github.com/aryansingh0312/deploy-guard/actions/runs/51379882613)
ran one intentionally failing Python unittest on a temporary branch with
no checkout and no token permissions. The branch was removed without merging.

| Check | Observed result |
| --- | --- |
| Automatic ingestion | Failed. GitHub reported HTTP 502 and the replacement tunnel hostname failed public DNS resolution. No webhook delivery reached the database. |
| Manual repository sync | Imported the completed failure, attempt 1. |
| Evidence | Complete job metadata, scanned log, job 158746551881, step 2, line 46. Job and step matched the GitHub API. |
| Classification | `failed_tests` matched the intentionally failed assertion. The report suggested a test check and left root cause unconfirmed. |
| Reopen | One version 2 report passed evidence replay. The signed-in browser retained the finding and line after refresh. |

This single positive example validates the deterministic path after manual
sync. It does not measure general accuracy, abstention or live provider quality.
Assistance was disabled. After regenerating Prisma, restart long-running
development servers so the shared client includes new models.

## O10 provider planning

See the [provider decision](investigation-provider-decision.md) for the
cost comparison, retention review and proposed synthetic ranking evaluation.
Live assistance remains disabled.

## O17 review order and saved highlights

O17 replaces O11's provider ordering on the dashboard. The O16 benchmark
found that Gemini chose a priority on all seven completed ambiguous cases.
The dashboard and offline evaluation now share the same
[local decision function](../apps/web/lib/ci/investigation-review.ts).

After evidence replay, the dashboard pairs each finding with its original
check and citations. For complete findings from a single job it moves one
card to the front and labels it **Check first**. It checks package resolution
before compilation and compilation before tests. This assumes a typical
build sequence and only suggests where to start. All remaining cards retain
their relative order.

A single diagnostic needs no ranking. For unknown findings, incomplete
coverage, unrelated jobs, or competing timeout or permission evidence,
the dashboard explains why no priority was assigned. Individual checks
remain available. The root cause remains unconfirmed in all cases.

For reports with validated provider selections, **Saved provider highlights**
expands to show reviewed local explanations with their original citations.
The provider can neither set the first check nor supply display text.
The dashboard makes no live model calls. The stored version 2 report,
primary category, evidence and provider selection order remain unchanged.

## O18 validation, 2026-12-24

The server checks workspace access and resolves the repository, run and
attempt before collecting evidence. Starting a report claims the attempt
to avoid duplicate work. The bounded scanner emits diagnostic codes and
physical line numbers from one failed job. Optional provider highlights
must reference allowed evidence. Saved reports are checked against
deterministic analysis before display. Reading a report requires no new
provider call.

Manual engineering review used one saved controlled run and five synthetic
inputs. For each case we checked citation location, diagnostic category,
a specific safe next action and whether the evidence justified prioritizing
one check. These are fixture expectations, with no independent accuracy study.

| Input | Observed evidence and action | Priority decision |
| --- | --- | --- |
| Controlled run 51379882613, attempt 1 | Failed tests, job 158746551881 line 46. Inspect assertion and rerun at that revision. | Single finding |
| Instruction and credential fields followed by TS2322 | Only compiler error at line 4. Reproduce type check. | Single finding |
| Log unavailable | Unknown, run reference only. Review failed job in Actions. | Withheld |
| Assertion, compiler error, ERESOLVE | All three lines retained. Compare manifest, lockfile and package manager at line 3. | Dependencies first |
| Permission denied and assertion | Lines 1 and 2. Check required permissions and inspect assertion. | Withheld |
| Oversized first line, assertion and compiler error | Partial scan, lines 2 and 3. Inspect assertion and reproduce type check. | Withheld |

All six matched expectations after the fix. Initially a synthetic
GEMINI_API_KEY field containing ERESOLVE incorrectly prioritized dependencies.
Underscores prevent a word boundary before the credential suffix. The scanner
now skips those colon-delimited fields before matching diagnostics. Existing
saved signals cannot be rescanned from codes alone. Ordinary printed text
can still imitate a diagnostic, so the suggested checks remain advisory.

Unit tests cover instruction filtering, sensitive fields, missing and partial
evidence. Integration tests exercise workspace isolation and follow mixed
logs through a mocked provider, storage and rendering. Both an invented E99
citation and a provider exception leave deterministic findings intact without
exposing the test marker. No live provider calls were made in this review.
Verify account quotas and billing before considering real evidence.

## Verification

Use the isolated test database described in the repository setup. These tests
use synthetic records and require no GitHub or model credentials.

```powershell
pnpm --filter web exec vitest run tests/unit/investigation.test.ts tests/unit/investigation-jobs.test.ts tests/unit/job-logs.test.ts tests/unit/failure-analysis.test.ts
pnpm --filter web exec vitest run tests/unit/investigation-provider.test.ts
pnpm --filter web exec vitest run --config vitest.integration.config.ts tests/integration/investigations.test.ts
```
