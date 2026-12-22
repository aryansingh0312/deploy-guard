# Failure investigation contract v1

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

## Verification

Use the isolated test database described in the repository setup. These tests
use synthetic records and require no GitHub or model credentials.

```powershell
pnpm --filter web exec vitest run tests/unit/investigation.test.ts
pnpm --filter web exec vitest run --config vitest.integration.config.ts tests/integration/investigations.test.ts
```
