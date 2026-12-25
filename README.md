# DeployGuard

[![Code quality](https://github.com/aryansingh0312/deploy-guard/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/aryansingh0312/deploy-guard/actions/workflows/ci.yml)
[![Dependency audit](https://github.com/aryansingh0312/deploy-guard/actions/workflows/dependency-audit.yml/badge.svg?branch=main)](https://github.com/aryansingh0312/deploy-guard/actions/workflows/dependency-audit.yml)

DeployGuard helps developers review a change before GitHub Actions finishes and investigate a failure afterward. It keeps the original assessment, the CI outcome and the investigation together so you can see **what was known at each point in time**.

[Open DeployGuard](https://deployguard-production-66767627.up.railway.app) · [Product tour](docs/product-tour.md) · [Try the local walkthrough](#try-the-local-walkthrough) · [Read the model card](docs/model-card.md)

[![DeployGuard landing page with Get started and Explore platform buttons](docs/screenshots/landing.png)](docs/product-tour.md)

## Follow one workflow run

The [illustrated walkthrough](docs/product-tour.md) follows a push through the dashboard. The workflow passed, but the earlier assessment stayed **Unknown** because change evidence was unavailable.

[![DeployGuard assessment showing unknown severity, no prediction attempt and a successful workflow](docs/screenshots/assessments.png)](docs/product-tour.md#3-review-the-evidence-available-before-the-outcome)

1. **Connect a repository.** Sign in with GitHub, open **Settings → Integrations** and install the GitHub App. Choose an authorized repository under **Repositories** and sync its history. Installation depends on access to the registered GitHub App.
2. **Review the change.** Open **Assessments** for an eligible push or pull request. Inspect the available change and dependency evidence, missing inputs and suggested review actions. A manual history sync cannot recreate what was known before a run.
3. **Compare attempts.** Open **CI History** from the assessment. A rerun keeps the same GitHub run ID but gets a new attempt number. Check both before comparing results.
4. **Investigate a failure.** Choose **Investigate → Start investigation**. When evidence is available, the saved report identifies the failed job, cites relevant log lines and suggests a check. If log access is denied, the report can leave the cause unknown.

### What the results mean

| Signal | How to interpret it |
| --- | --- |
| Assessment severity | Rules evaluate evidence available at the assessment cutoff. Unknown means evidence is insufficient to assign severity. |
| CI outcome | GitHub reports how that specific workflow attempt finished. A failed workflow alone cannot establish a production outage. |
| ML probability | Live scoring is disabled. Model Analytics separates coverage from scored outcomes. The [offline baseline](docs/model-card.md) flagged every pull request run and missed every push failure on both held-out partitions. |
| Investigation | Deterministic checks use evidence collected after failure. Live Gemini assistance is disabled. Findings leave the earlier assessment unchanged. |

### Why live scoring is off

In the chronological test, the offline model caught 67.25% of failures but generated 52,883 false alerts. At the selected threshold, it flagged every pull request run and missed every push failure. In a separate synthetic investigation pilot, Gemini picked a finding even when the evidence called for abstaining.

[Explore the evaluation, error counts and release criteria](docs/ml-evaluation.md)

## How it works

**Explore the architecture** · [System overview](docs/architecture.md#system-overview) · [Database relationships](docs/architecture.md#database-relationships) · [Webhook sequence](docs/architecture.md#webhook-sequence) · [Risk assessment](docs/architecture.md#risk-assessment)

DeployGuard runs a **Next.js 16 web service** and a **Node.js worker** on Railway. Both use TypeScript and Prisma 7 with PostgreSQL 17. The web service handles Auth.js sessions, workspace authorization and signed webhook intake. The worker processes stored deliveries independently of the HTTP request.

| Component | Responsibility |
| --- | --- |
| [GitHub webhook route](apps/web/app/api/webhooks/github/route.ts) | Verify the signature over the raw request body before parsing the event. |
| [Delivery storage](apps/web/lib/dal/github-webhooks.ts) | Check repository and installation ownership and deduplicate deliveries. |
| [Worker](apps/web/lib/services/webhook-worker.ts) | Claim queued deliveries with PostgreSQL row locks and a time-limited lease so another worker can recover abandoned work. |
| [Prisma schema](apps/web/prisma/schema.prisma) | Relate workspaces, repositories, workflow attempts, assessments and saved investigations. |
| [Dashboard](apps/web/app/%28workspace%29/dashboard) | Present workspace-scoped CI history, assessments, dependencies, investigations and model analytics. |

GitHub OAuth signs people in. A separate GitHub App grants repository access. This lets a signed-in user work with selected repositories without giving the login app broad repository permissions.

## Try the local walkthrough

Use **Node.js 22**, **pnpm 12.28.0** and **Docker Compose**. Run the commands from the repository root in PowerShell. This walkthrough needs no GitHub credentials, provider keys or public webhook endpoint.

The integration suite clears test data. Use only the disposable `deployguard_test` database on `127.0.0.1:5434`. The commands below read its local credentials from [compose.test.yaml](compose.test.yaml). Run them in a fresh terminal with no existing `apps/web/.env.test` override.

```powershell
pnpm install --frozen-lockfile
pnpm db:test:up
$db = (docker compose -f compose.test.yaml config --format json | ConvertFrom-Json).services.'postgres-test'.environment
$env:DATABASE_URL = "postgresql://$($db.POSTGRES_USER):$($db.POSTGRES_PASSWORD)@127.0.0.1:5434/deployguard_test"
pnpm --filter web exec prisma generate
pnpm db:test:migrate
pnpm --filter web exec vitest run --config vitest.integration.config.ts tests/integration/webhook-worker.test.ts -t "traces one signed"
```

Expect **one passing test**. The name filter skips the other worker tests. The test sends a signed request, records an assessment, completes the run with a failure and reopens the saved investigation. It uses real PostgreSQL and application code with simulated authentication, GitHub and prediction responses. See the [expected observations](docs/controlled-walkthrough.md).

Run `pnpm test:all` in the same terminal for the full unit and integration suites. When finished, run `pnpm db:test:down` and close that terminal to discard the test connection settings.

## Run the web app locally

In a separate terminal, start the development database and create a local configuration file if you don't already have one.

```powershell
pnpm install --frozen-lockfile
docker compose up -d --wait postgres
if (!(Test-Path apps/web/.env)) { Copy-Item apps/web/.env.example apps/web/.env }
```

1. Set `DATABASE_URL` in `apps/web/.env` using the development credentials in [compose.yaml](compose.yaml). Verify the target is `deployguard` on `127.0.0.1:5433`.
2. Set `AUTH_URL` to `http://localhost:3000` and generate a random `AUTH_SECRET`. Register a development GitHub OAuth app with callback `http://localhost:3000/api/auth/callback/github`. Set `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET`.
3. Follow the [GitHub App setup guide](docs/github-app-setup.md) for installation, repository access and webhook delivery. Keep private keys outside the repository and credentials in ignored environment files.

```powershell
pnpm --filter web exec prisma generate
pnpm --filter web exec prisma migrate deploy
pnpm --filter web dev
```

Open [localhost:3000](http://localhost:3000). For automatic updates, run `pnpm --filter web webhooks:worker` in another terminal with the same development configuration. GitHub needs a reachable HTTPS webhook endpoint for live delivery.

## Engineering guides

- [CI prediction and evidence cutoffs](docs/ci-prediction.md) · [Dataset selection](docs/ci-datasheet.md)
- [Failure investigation](docs/failure-investigation.md) · [Provider evaluation](docs/investigation-provider-decision.md)
- [Railway deployment and startup checks](docs/deployment.md) · [CI workflow](.github/workflows/ci.yml) · [Dependency audit](.github/workflows/dependency-audit.yml)

Changes to `main` go through a pull request. The required `quality` and `audit` checks cover lint, types, unit tests, migrations, integration tests, the production build and dependency advisories.
