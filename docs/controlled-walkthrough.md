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
different runs. A single live trace still requires an eligible request
before completion. A manual sync cannot recreate the missing cutoff.
