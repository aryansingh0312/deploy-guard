# Register a development GitHub App

The existing Auth.js OAuth app signs people in. Create a separate private GitHub App for repository access. Start installation from DeployGuard's Integrations page so the server can verify the returning browser.

## Registration

1. Open [New GitHub App](https://github.com/settings/apps/new) under your personal account. Use a unique name such as `deployguard-<your-handle>-dev`. Use your GitHub profile URL as the homepage during development.
2. Enter the development URLs below. Leave **Request user authorization (OAuth) during installation** unchecked so that GitHub shows the setup URL field. Keep user token expiration enabled. Leave device flow and redirect on update off.
3. Clear **Active** under Webhook during registration. Test the development endpoint and worker described in K6 before enabling live delivery.
4. Under repository permissions choose **Read-only** for Actions and Pull requests. Keep the required Metadata read permission. Leave Contents, organization and account permissions unset. Revisit Contents only if a later endpoint requires it.
5. Select **Only on this account** and create the app. Use a separate registration for production.

| Field | Development | Production example |
| --- | --- | --- |
| Setup URL | `http://localhost:3000/api/github/install/callback` | `https://app.example.com/api/github/install/callback` |
| Callback URL | `http://localhost:3000/api/github/authorize/callback` | `https://app.example.com/api/github/authorize/callback` |
| Webhook URL (K) | Leave blank | `https://app.example.com/api/webhooks/github` |

Keep the existing login callback at `/api/auth/callback/github`. Replace the example production origin with your actual HTTPS site.

## Configure the server

Copy only the five GitHub App entries from [the template](../apps/web/.env.example) into your existing ignored `apps/web/.env`. Preserve the existing database and Auth.js settings.

| Variable | Source |
| --- | --- |
| `GITHUB_APP_ID` | Numeric App ID on the app settings page |
| `GITHUB_APP_SLUG` | Final segment of the public app link at github.com/apps/… |
| `GITHUB_APP_CLIENT_ID` | Client ID from this GitHub App |
| `GITHUB_APP_CLIENT_SECRET` | Generate a new client secret on the app settings page |
| `GITHUB_APP_PRIVATE_KEY` | Generate a private key and put the complete PEM text inside double quotes, preserving line breaks or using literal `\n` separators |

Store the downloaded PEM outside the repository. Keep secret values out of screenshots, commits, chat and browser code. Use managed secrets in production. Generate keys separately for each environment.

From the repository root run

```powershell
pnpm --filter web github:check
```

The checker reads the web package's .env and inherited environment. It checks field formats and parses the RSA private key locally. Success cannot establish that GitHub accepts the credentials or that the key belongs to this app. Restart the dev server after editing the environment.

## Verify the GitHub App identity (J3)

After the local check passes, run `pnpm --filter web github:verify` from the repository root. This signs a short-lived RS256 JWT using the local key and sends it to GitHub's [authenticated app endpoint](https://docs.github.com/en/rest/apps/apps#get-the-authenticated-app). Success confirms the app ID and slug. The client secret and private key stay local. This check does not install the app or test repository access.

If GitHub returns 401, check the system clock and that the client ID and signing key belong to the same app. For an identity mismatch, check the numeric app ID and slug. Keep tokens and keys out of logs.

The server-only token helper takes a workspace ID and a local binding ID. It requires repository connection permission and an active binding. It requests read-only access across repositories granted to that installation. Future repository selection must still enforce workspace ownership. No token is stored in the database. Rate-limited calls expose a retry delay to the server caller without automatically repeating requests.

## Installation initiation (J4)

The Server Action derives the current workspace and checks `repository:connect`. It looks up the Auth.js database session using the standard HTTP or HTTPS session cookie and the authenticated membership's user ID. Revisit this lookup if the cookie names or session strategy change.

The [GitHub installation URL](https://docs.github.com/en/apps/sharing-github-apps/sharing-your-github-app) carries a random 32-byte state value. Avoid logging redirect URLs and callback query parameters. PostgreSQL stores the SHA-256 digest, session ID, membership ID and expiration. Starting again in the same session replaces the previous state. It expires at the earlier of ten minutes or session expiry. Expired rows are rejected and remain until replacement or session or membership deletion.

## Verify a personal installation (J5)

1. Set `AUTH_URL` to the application origin matching the callback registration. Restart the web server after changing environment variables or regenerating Prisma.
2. Sign in at that origin. Open Settings → Integrations → Connect GitHub. Use your personal account, choose only a controlled test repository and review the requested permissions before installing.
3. Authorize the GitHub App using the same account you signed in with. Return in the same browser within ten minutes. Verify the GitHub login and last verification time.
4. On failure start a fresh attempt. Check the registered URLs, client secret and account. Never share callback URLs, codes, cookies or tokens. Configure any proxy or production request logs to omit callback queries.

The setup callback rotates the digest atomically and stores a candidate installation ID plus a temporary PKCE verifier. The second callback consumes this row before exchanging the code. The user access token is used in memory for GitHub identity and accessible installations. The search is limited to ten pages of 100 entries. The app, installation and personal owner IDs must match. Organization and suspended installations are rejected.

Before binding, the transaction rechecks the session, membership, linked identity and workspace ownership. Active bindings may be verified again in place. A conflicting workspace cannot claim an existing installation.

## Connect repositories (J6)

Open Repositories → Connect repository. Select repositories from the current page, then choose Connect selected. Reopen the picker to confirm the rows show Connected. Save each page separately. The picker uses a metadata-only installation token for [GitHub's installation repository list](https://docs.github.com/en/rest/apps/installations#list-repositories-accessible-to-the-app-installation).

Each submission checks the current grant page again and writes up to 25 repositories in one transaction. If access or page ordering changed, refresh and reselect. Existing rows keep their local IDs and history. A repository linked to a different installation cannot be reassigned here. PR and workflow counts reflect locally stored records.

## Read repository status (J7)

Connection badges use the locally stored installation status. An unlinked repository has no installation. Suspension and revocation retain historical records.

Each repository tracks PR and workflow imports independently. Only set `pullRequestsSyncedAt` or `workflowRunsSyncedAt` when the corresponding history import completes successfully, including an empty result. Never infer these dates from metadata updates, installation verification or another repository. A dash means no import date and no stored records. Positive counts without an import date are labeled as local records.

On failure retain prior successful dates and record `lastSyncFailedAt`. The warning persists until both histories have a successful import at or after the failure.

## Verify installation access (J8)

Owners and admins can use **Settings → Integrations → Check GitHub access** to refresh an active or suspended personal installation. A confirmed suspension blocks new installation tokens. After GitHub restores access, check again to resume. A revoked binding stays revoked. Reinstalling creates a separate binding and existing repositories do not automatically transfer.

Before issuing a token, the server checks the [authenticated app installation](https://docs.github.com/en/rest/apps/apps#get-an-installation-for-the-authenticated-app) and compares the app, account and installation IDs. This check blocks requests on failure. Use the settings action to persist the latest result. Webhook updates are planned for K.

On a 404 the server verifies the configured app identity and checks the app installation list for absence. If the response is inconclusive, including when ten full pages are exhausted, the stored status stays unchanged. Timeouts, rate limits, unexpected responses and credential errors also preserve the previous status. Refreshing access never deletes repository or CI history.

## Import recent history (K1)

As an owner or admin, open **Repositories** and choose **Sync repository** on an active connection. The server scopes a read-only token to that repository and verifies its ID and owner. It refreshes metadata, up to 20 recently updated [pull requests](https://docs.github.com/en/rest/pulls/pulls) with individual change counts, and up to 100 recent [workflow runs](https://docs.github.com/en/rest/actions/workflow-runs). Each click reads the recent window again. Older stored rows remain available. Run attempts are distinct when observed.

Check both sync dates. A successful empty import displays zero when there are no stored records. If one history fails, its previous data and success date remain. Check installation access and permissions before retrying. Wait for the rate limit to reset if prompted.

The run list supplies creation and update times. An update can occur after completion, so imported runs without a known completion time stay out of duration calculations. Their recorded outcomes still contribute to the activity chart.

## History ordering (K2)

Apply the history migration and regenerate Prisma Client before restarting the dev server. Existing records have a null `githubUpdatedAt` until a dated snapshot reaches them. Syncing only refreshes the recent window.

GitHub's `updated_at` orders snapshots within one PR or one workflow attempt. The importer can create a record without a version. An undated snapshot cannot overwrite an existing record. Older updates are ignored. At equal times the importer allows a merge, forward workflow progress or a missing completion result to be filled. Conflicting outcomes at the same time keep the stored value.

A merged PR stays merged and a completed attempt stays completed. A rerun has a separate attempt number. The local Prisma `updatedAt` tracks database writes and never substitutes for the provider version or completion time.

## Sync jobs (K3)

After applying migration 9, regenerate Prisma Client and restart the development server. Open **Repositories** and sync a controlled repository. **Latest sync** shows the most recent job, its duration, any retries and how many PRs and workflow runs GitHub returned. These counts include records already stored. An unavailable history has no count. Refresh the page to see jobs started in another tab.

The Server Action reserves a job in PostgreSQL before fetching data. Only one job can run per repository. The job and history commit together on success or partial success. If the history transaction rolls back, the service records a failure separately. The table stores timing, counts and state without response bodies or credentials.

Repository metadata and history reads share two retries for transient network errors and selected HTTP failures. Delays are 250 ms and 500 ms. Authorization and token requests are outside this retry loop. A rate limit stops further reads and blocks sync for that repository until the displayed time. Retry manually after the cooldown.

Execution runs in the initiating request. The job record survives a server interruption. After ten minutes, refresh to see **Interrupted** and start a new sync. Expired jobs cannot commit history. No independent worker resumes abandoned jobs.

## Verify webhooks (K4)

`POST /api/webhooks/github` verifies deliveries and records authorized events. Run an initial manual sync for recent history. Individual events only refresh the affected resource.

For an isolated delivery test, set a dedicated random `GITHUB_WEBHOOK_SECRET` in the ignored server environment and restart Next.js. Use exactly the same secret for the development GitHub App. Keep it separate from OAuth credentials and the app private key. GitHub needs a reachable HTTPS URL to send a live delivery. The automated checks below use temporary credentials and require no public endpoint.

From the repository root, with the isolated test database running and migrated, run

```powershell
pnpm --filter web exec vitest run --pool threads --no-cache tests/unit/github-webhook.test.ts
pnpm --filter web exec vitest run --config vitest.integration.config.ts --pool threads --no-cache tests/integration/github-webhook.test.ts
```

DeployGuard limits these JSON requests to 1 MiB. The server checks [GitHub's SHA-256 signature](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries) over the original bytes before decoding JSON. The signature authenticates the body. Delivery and event headers are validated separately against the [event format](https://docs.github.com/en/webhooks/webhook-events-and-payloads).

Signed pings need no installation. Repository events require an active personal installation, matching owner and a repository linked to that installation. The supported pull request actions are opened, reopened, synchronize, closed, edited, ready_for_review and converted_to_draft. Workflow runs support requested, in_progress and completed. Installation events use the existing personal binding and configured GitHub App ID.

| HTTP result | Meaning |
| --- | --- |
| 204 | Signed ping, recorded event or matching redelivery |
| 400 | Invalid delivery ID, event, action or payload |
| 401 | Missing or invalid signature |
| 403 | No authorized repository binding |
| 409 | Existing delivery ID with different content or binding |
| 413 or 415 | Payload too large or unsupported media type |
| 503 | Webhook secret unset or database transaction unavailable |

## Durable webhook receipts (K5)

Apply migration ten, regenerate Prisma Client and restart Next.js. Each accepted repository event records its delivery UUID, local repository, external installation, event, action, resource identifiers, provider timestamp when available, SHA-256 body digest, status and local timestamps. No raw payload or credentials are stored. Pings create no records.

The intake transaction locks the connected repository and checks the active personal installation before inserting. PostgreSQL enforces one receipt per delivery UUID. A matching redelivery leaves the original status intact. After a 503, correct the configuration or database problem and [redeliver the failed event](https://docs.github.com/en/webhooks/using-webhooks/best-practices-for-using-webhooks#use-the-x-github-delivery-header). Reusing an ID with a changed body returns 409. The ID comes from an unsigned header, so a new ID can produce another receipt for the same body.

Strictly older snapshots are marked STALE when a newer eligible receipt or imported version exists for the same PR or workflow attempt. A newer receipt can supersede older pending receipts. Equal and undated versions stay pending for reconciliation. Confirmed local revocation cancels pending receipts. Unlinked repositories fail authorization and local repository deletion cascades to receipts.

## Process deliveries (K6)

Apply migration eleven, regenerate Prisma Client and restart the web process. In a separate terminal at the repository root, run the PostgreSQL worker with the same server environment as the web app.

```powershell
pnpm --filter web webhooks:worker
```

Use `pnpm --filter web webhooks:worker --once` to attempt at most one due receipt. The continuous command polls every three seconds while idle. Keep it running under a process supervisor when deployed. The process needs the web package's TypeScript runtime and generated Prisma Client. It stops claiming new work on Ctrl+C.

The worker locks one due row with `FOR UPDATE SKIP LOCKED`. The transaction ends before network requests. Each claim increments the attempt counter and grants five minutes to commit. An expired attempt cannot commit history. Temporary failures retry after five and ten seconds, with provider cooldowns taking precedence. The worker allows three processing attempts. Failed receipts stay visible in PostgreSQL. Redelivery preserves existing state. Use a manual sync to reconcile recent history after a failure.

For a controlled development test, configure the same random webhook secret on both sides, point the development app at a reachable HTTPS endpoint ending in `/api/webhooks/github`, and subscribe to Pull request and Workflow run events. Keep the worker running. Open a PR or run a workflow on an already connected test repository. Check the delivery response and refresh Pull Requests or CI History after processing. HTTP 204 acknowledges intake. A processed receipt and the expected current data confirm the worker completed.

PR and workflow deliveries fetch current details for the exact PR or run attempt with a single-repository token. The worker checks the binding again before saving and commits history and receipt status together. Full-sync timestamps stay unchanged.

Installation creation, deletion, suspension, restoration, permission acceptance and installation repository changes trigger a live verification of an existing binding. New installations still require interactive authorization. Active grants are checked across up to ten pages of 25 repositories each. An incomplete list cannot remove links. A complete list detaches missing repositories and preserves local history. Newly granted repositories require explicit connection. Revocation cancels outstanding work.

## Recover failed updates (K7)

After migration twelve, regenerate Prisma Client and restart both the web process and the worker. Open **Repositories** to see up to ten failed GitHub updates, prioritizing those with fewer manual retries. The section disappears when no failures remain. Only safe messages reach the browser. Check installation access or wait for any displayed GitHub cooldown before retrying.

Owners and admins can choose **Retry update** for a linked resource or an eligible installation event. Each click queues a single worker attempt. The original receipt allows up to three automatic attempts plus two manual retries. The attempt number keeps increasing so an older worker cannot commit for a newer claim. Refresh after processing to see the result. A queued retry is not proof of success. If retries run out, use **Sync repository** to reconcile recent history or **Check GitHub access** for the installation. A manual sync does not erase a failed receipt.

### Receipt retention

Run the operator command from the workspace root using the target workspace slug. Review the server environment and database target first. The default command only counts the next eligible batch.

```powershell
pnpm --filter web webhooks:cleanup <workspace-slug>
```

Replace the placeholder with the actual slug. Append `--apply` only for an intentional deletion. Each invocation selects up to 100 processed, failed, stale or cancelled receipts last updated more than 30 days ago. The delete rechecks eligibility to protect newly queued work. No automatic purge is scheduled. Pending and processing deliveries, imported history and sync jobs are preserved.

Deleting a receipt also removes its delivery ID from deduplication. An old redelivery can then be admitted again. GitHub access checks and history version checks still apply.

## Read the dashboard (K8)

The overview includes retained records from saved repositories. The connected count includes only active GitHub bindings. The PR and CI sync dates show the latest successful manual import of each kind across the workspace. The fractions count saved repositories with a successful import. The webhook date comes from the most recent retained, processed PR or workflow delivery. An installation check never advances these dates.

The success rate divides successful attempts by all completed attempts with a recorded conclusion. Cancelled and skipped attempts count in that denominator and appear under Other in the chart. Only the FAILURE conclusion counts as failed. The chart groups outcomes by UTC start date, falling back to run creation when the start is unknown. It covers today and the preceding six UTC days. The summary covers all stored history. Expand **Daily counts** to inspect the chart values.

Select a recent workflow or PR to open a repository-scoped search in the corresponding history table. Filters affect the table only. Workflow searches include attempts sharing the same run ID. If the table is empty, clear filters before checking the repository's sync dates.

## Local recovery for failed workflow deliveries (O9)

When public webhook delivery fails, keep the local web server on port 3000
and the regular worker running. Start the optional recovery command in a
separate terminal. Use Node 22.14 or newer for JSON source preservation.

```powershell
pnpm --filter web webhooks:recover
```

For one check, use `pnpm --filter web webhooks:recover --once`. Stop the
continuous process with Ctrl+C. It requires the local development database
at 127.0.0.1:5433/deployguard, the app credentials and the webhook secret.

Each pass reads the latest 30 app delivery summaries and attempts up to
five failed workflow completions (HTTP 5xx or zero) from the last 15 minutes.
It waits one minute between passes. This costs one list request plus one
detail request per attempt. Recorded delivery IDs and disconnected repositories
are skipped. Busy apps can exceed the window. Check CI History and use manual
sync for older gaps.

GitHub returns the payload as JSON. Recovery forwards it only when the
reconstructed bytes match the original signature. It sends the original
delivery ID, event and signature to the fixed loopback route without following
redirects. The route checks the signature and repository binding again.
An accepted count means the endpoint returned 204. Verify the workflow in
CI History to confirm the regular worker processed the receipt.

Recovery cannot reconstruct pre-run observations, pull request events or
installation changes. A healthy public webhook endpoint is still required
for those events. Disable polling when direct delivery is restored.

## GitHub references

- [Registration options](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/registering-a-github-app)
- [Setup URL and installation ID verification](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url)
- [Managing private keys](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps)
