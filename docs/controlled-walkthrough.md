# DeployGuard controlled walkthrough

## Repeatable integration check

Run from the repository root with the disposable PostgreSQL database migrated.
The integration setup clears its fixtures and checks for `deployguard_test`
on `127.0.0.1:5434`. Keep the development database separate.

```powershell
pnpm --filter web exec vitest run --config vitest.integration.config.ts tests/integration/webhook-worker.test.ts -t "traces one signed"
```

The test begins with a connected fixture and a simulated owner session.
GitHub, the prediction service and the log response are mocked. The webhook
handler, worker, database, assessment and investigation services run locally.

1. Sync an empty history and verify there are no assessments.
2. Send a signed workflow request. Check that the queued attempt has an
   unknown severity and an unavailable prediction before sending the outcome.
3. Complete that attempt with a failure. The assessment should offer an
   investigation without starting one.
4. Collect verified failed-job metadata with log access denied. The saved
   report should explain the missing log and leave the cause unknown.
5. Reopen the report. Check that no further network requests occur, the
   original findings and prediction are unchanged, and analytics counts
   one check, one binary outcome and zero scored pairs.

## Signed-in walkthrough

Use a controlled repository. Record the repository, run ID, attempt and
commit together when comparing screens. Keep credentials and logs private.

- From Dashboard, use Tab to reach **Skip to dashboard content** and Enter
  to move focus to the main area. On a narrow screen, open navigation and
  press Escape. Check that focus returns to the menu button.
- In Repositories, confirm the installation and latest sync. In Assessments,
  open the repository and PR links. Check that the selected run opens the
  correct attempt in CI History. Clear the attempt to compare retries.
- Check Dependencies for coverage and follow the assessment link. Path
  checks are optional and contact GitHub. Changed PR revisions may be unavailable.
- Filter CI History by a known absent run. Confirm the empty message and
  reset the filters. Expand **Daily counts** with the keyboard.
- For a failed run, open Investigator and review the cited job, line and
  suggested check. Refresh to verify persistence. Starting a new investigation
  collects evidence and requires repository connection permission.
- In Model Analytics, compare the latest check with the same attempt.
  An unavailable prediction contributes to check coverage only. Offline
  benchmark results describe a different population.
- In a signed-out window, confirm protected pages redirect to login.
  Test cross-workspace denial with disposable fixtures. For a recoverable
  error in a test environment, restore access and try the retry button.

## Local evidence reviewed on 2026-12-24

The connected installation was active and both sync timestamps were present.
Run 50879528207 attempt 1 had complete PR evidence, medium severity and a
successful outcome. The separate [controlled failure](failure-investigation.md#o8-live-check-2026-12-23)
51379882613 attempt 1 replayed successfully with a test failure at job
158746551881, line 46. It had no pre-run assessment. These checks cover
different runs. A manual sync cannot recreate the missing cutoff.

## Live P7 trace, 2026-12-24

[Run 51606450275](https://github.com/aryansingh0312/deploy-guard/actions/runs/51606450275)
used a temporary branch with no checkout and no token permissions. The
branch was deleted without merging. The installation was already connected.
The existing main smoke run 51606088119 also passed and was recovered locally.

| UTC | Verified observation |
| --- | --- |
| 14:38:27 | GitHub workflow start timestamp for attempt 1. |
| 14:38:28.894 | The local handler accepted GitHub's signed request. A push snapshot recorded unavailable change coverage and unknown severity. |
| 14:38:34 | Job 159507658639 started, about five seconds after the assessment cutoff. |
| 14:40:04 | Step 3 failed its intentional Python assertion. |
| 14:40:28.153 | The local handler received the signed completion. Both delivery records reached PROCESSED. |

The investigation persisted one verified finding, `failed_tests`, at job
159507658639 line 42. Replaying the stored report recommended inspecting
the failed assertion and rerunning the affected test at this revision.
No prediction attempt was recorded. The workflow start timestamp preceded
the cutoff, so this is not a scored pre-start example.

Direct webhook delivery returned HTTP 502. For this test only, the original
signed request was checked against the branch, SHA, installation, repository
and live queued run before local forwarding. The existing one-shot recovery
worker handled the completion. Routine recovery covers completed runs only.
This walkthrough does not establish automatic request delivery.

The signed-in reviewer confirmed skip-link navigation, Dependencies and
Model Analytics, and the failed-test finding with its line after refresh.
Signed-out requests to nine dashboard routes returned streamed login redirects.
Empty states, access denial and retry controls have automated coverage.
A signed-in walkthrough of those remaining states is still pending.
