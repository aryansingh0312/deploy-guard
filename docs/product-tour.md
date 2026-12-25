# Follow a GitHub Actions run through DeployGuard

[Open DeployGuard](https://deployguard-production-66767627.up.railway.app) · [Architecture](architecture.md) · [Run the local example](../README.md#try-the-local-walkthrough)

Follow push **#51776202707**, attempt **1**, at commit `f40b54a`. The workflow passed. Why does the assessment still say **Unknown**? Compare the evidence available when GitHub requested the run with the outcome recorded later.

The screenshots show one workspace at capture time. Links to the live dashboard open your own workspace, where the numbers may differ.

## 1. Connect a repository

Choose **Sign in** on the [landing page](screenshots/landing.png). After signing in with GitHub, open **Settings → Integrations** and install the GitHub App on a repository you control. Installation requires access to the registered app. If you don't have access, the [local example](../README.md#try-the-local-walkthrough) uses simulated GitHub responses.

In [Repositories](https://deployguard-production-66767627.up.railway.app/dashboard/repositories), choose **Connect repository** and select the repository. Use **Sync repository** to import recent history. Check **Latest sync** for the result and counts. A successful sync can return zero runs when the repository has no Actions history.

![Repositories showing two connected public repositories and their sync history](screenshots/repositories.png)

The two cards show different paths into DeployGuard. The first repository has 25 stored runs. The second shows a successful sync that returned zero runs.

## 2. Find a run

Open [Release overview](https://deployguard-production-66767627.up.railway.app/dashboard). Check history coverage before reading the activity chart. Select a recent workflow to open its filtered history. For a new change, use a push or pull request that triggers GitHub Actions. Manual dispatch can populate CI History without producing a pre-run assessment.

![Release overview showing 25 recorded CI attempts and one of two repositories synced](screenshots/overview.png)

The overview reports **25 of 25 recorded outcomes passed**. Only one of two repositories shows a completed CI sync, so the percentage describes the available history.

## 3. Review the evidence available before the outcome

In [Risk assessments](https://deployguard-production-66767627.up.railway.app/dashboard/assessments), find the matching repository and revision. Expand **Review actions** to inspect the findings. When severity is **Unknown**, check which inputs were missing. A manual sync after completion cannot recreate a missed cutoff.

![Run 51776202707 showing unknown severity, unavailable evidence and a successful first attempt](screenshots/assessments.png)

For this push, the assessment had no file count or churn at the cutoff. **Success** describes the later CI result. The original severity stays **Unknown** so a reviewer can still see what information was missing.

Open [Dependency changes](https://deployguard-production-66767627.up.railway.app/dashboard/dependencies) and compare **All assessments** with **Changes detected**.

![Dependency changes showing that run 51776202707 has no PR revision for a path check](screenshots/dependencies.png)

Here, the missing PR revision prevents a path check. That leaves open whether dependency files changed. To determine whether an installed package has a known advisory, check the [dependency audit](https://github.com/aryansingh0312/deploy-guard/actions/workflows/dependency-audit.yml) separately.

## 4. Check the outcome and investigate failures

In [CI History](https://deployguard-production-66767627.up.railway.app/dashboard/ci-history), compare the run ID and attempt number. A successful retry can share a run ID with an earlier failure. Use the [failure filter](https://deployguard-production-66767627.up.railway.app/dashboard/ci-history?conclusion=FAILURE) to find the original attempt.

![CI History showing 25 recorded runs, zero failures and unavailable average duration](screenshots/ci-history.png)

This history contains no failed runs. The example push needs no investigation. For a failed or timed-out attempt, open [Failure investigator](https://deployguard-production-66767627.up.railway.app/dashboard/investigator) and choose **View failures** or **View timeouts**.

![Failure investigator prompting the user to select a failed or timed-out attempt](screenshots/investigator.png)

Choose **Investigate** under the workflow name in CI History. Open the saved report or, if authorized, choose **Start investigation**. Compare the cited job, step or line with the corresponding GitHub Actions log. If your repository has no failures, try the [controlled walkthrough](controlled-walkthrough.md) to see how a saved investigation handles unavailable logs.

## 5. Check what was actually measured

Open [Model analytics](https://deployguard-production-66767627.up.railway.app/dashboard/model-analytics). **Scored pairs** counts attempts with both a pre-run score and a binary outcome. A recorded failure can appear in CI History without adding a scored pair. Live probability scoring and Gemini assistance are disabled. The [model card](model-card.md) describes a separate offline experiment.

![Model analytics showing 24 binary outcomes, zero scored pairs and no check recorded for the example run](screenshots/model-analytics.png)

The first row brings us back to run **#51776202707**. It has a successful outcome and no recorded prediction check. With zero scored pairs, these results cannot tell us how accurately a model predicts failures.
