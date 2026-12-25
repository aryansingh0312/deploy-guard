# From a pull request to a failure report

[Open DeployGuard](https://deployguard-production-66767627.up.railway.app) · [Architecture](architecture.md) · [Run the local example](../README.md#try-the-local-walkthrough)

Use one repository and follow the same run ID and attempt through the dashboard. The goal is to answer three questions. What changed? What did CI report? What evidence explains the result?

## 1. Connect a repository

Choose **Sign in** on the [landing page](screenshots/landing.png). After signing in with GitHub, open **Settings → Integrations** and install the GitHub App on a repository you control. Installation requires access to the registered app. If you don't have access, the [local example](../README.md#try-the-local-walkthrough) uses simulated GitHub responses.

In [Repositories](https://deployguard-production-66767627.up.railway.app/dashboard/repositories), choose **Connect repository** and select the repository. Use **Sync repository** to import recent history. Check **Latest sync** for the result and counts. A successful sync can return zero runs when the repository has no Actions history.

## 2. Find a run

Open [Release overview](https://deployguard-production-66767627.up.railway.app/dashboard). Check history coverage before reading the activity chart. Select a recent workflow to open its filtered history. For a new change, use a push or pull request that triggers GitHub Actions. Manual dispatch can populate CI History without producing a pre-run assessment.

## 3. Review the evidence available before the outcome

In [Risk assessments](https://deployguard-production-66767627.up.railway.app/dashboard/assessments), find the matching repository and revision. Expand **Review actions** to inspect the findings. When severity is **Unknown**, check which inputs were missing. A manual sync after completion cannot recreate a missed cutoff.

Open [Dependency changes](https://deployguard-production-66767627.up.railway.app/dashboard/dependencies) and compare **All assessments** with **Changes detected**. A changed manifest or lockfile warrants review. To determine whether an installed package has a known advisory, check the [dependency audit](https://github.com/aryansingh0312/deploy-guard/actions/workflows/dependency-audit.yml) separately.

## 4. Investigate a failed attempt

In [CI History](https://deployguard-production-66767627.up.railway.app/dashboard/ci-history), compare the run ID and attempt number. A successful retry can share a run ID with an earlier failure. Use the [failure filter](https://deployguard-production-66767627.up.railway.app/dashboard/ci-history?conclusion=FAILURE) to find the original attempt.

Choose **Investigate** under the workflow name. Open the saved report or, if authorized, choose **Start investigation**. Compare the cited job, step or line with the corresponding GitHub Actions log before acting on a suggested check. If logs are unavailable, review the coverage warning. The [Failure investigator](https://deployguard-production-66767627.up.railway.app/dashboard/investigator) also links to failures and timeouts when no attempt is selected.

## 5. Check what was actually measured

Open [Model analytics](https://deployguard-production-66767627.up.railway.app/dashboard/model-analytics). **Scored pairs** counts attempts with both a pre-run score and a binary outcome. A recorded failure can appear in CI History without adding a scored pair. Live probability scoring and Gemini assistance are disabled. The [model card](model-card.md) describes a separate offline experiment.
