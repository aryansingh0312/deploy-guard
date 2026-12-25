# DeployGuard on Railway

Use a separate production project and production GitHub credentials. Keep the
local databases, OAuth registration and GitHub App unchanged. This configuration
prepares two services from the same GitHub repository. It does not provision them.

## Service settings

Keep the source root at `/` for both services. The pnpm workspace and lockfile
are at the root and the web build imports `datasets/ghalogs-evaluation.json`.
Set the commands below directly in the Railway dashboard. Railway has
[deprecated legacy JSON configuration](https://docs.railway.com/config-as-code)
for new services. The two railway.*.json files are legacy references.
Verify the actual settings on the deployment details page.

| Service setting | Web | Worker |
| --- | --- | --- |
| Build command | `pnpm run build` | `pnpm --filter web exec prisma generate` |
| Pre-deploy command | `pnpm --filter web exec prisma migrate deploy` | Leave empty |
| Start command | `pnpm start` | `pnpm --filter web webhooks:worker` |
| Healthcheck path | `/api/health` | Leave empty |
| Networking | Public HTTPS | Private, no domain |

Keep PostgreSQL private. The root start script launches Web. Set the Worker
override before its first deployment to avoid starting a second web server.

Railpack uses Node 22.x and pnpm 12.28.0 from the root manifest. Install with
the frozen workspace lockfile, including build dependencies. Keep pruning
disabled during the first deployment. Prisma CLI and tsx are runtime dependencies
for pre-deploy migrations and worker startup. Both builds generate the ignored
Prisma client. Only Web builds Next.js and runs `prisma migrate deploy` before
startup. The worker has no HTTP listener. Next.js reads Railway's assigned
`PORT` automatically.

## Variables

Set values in Railway, never in Git. Do not upload local env files, test
credentials or development keys. Avoid logging the resolved connection URL.

| Scope | Variables |
| --- | --- |
| Both | `DATABASE_URL` referencing the same private production PostgreSQL URL, available during Prisma generation and at runtime |
| Both | `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`, `GITHUB_APP_PRIVATE_KEY` for the production GitHub App. The server accepts multiline PEM or literal `\n` separators. |
| Web only | `AUTH_URL` set to the final HTTPS origin, fresh `AUTH_SECRET`, and the production sign-in OAuth app's `AUTH_GITHUB_ID` and `AUTH_GITHUB_SECRET` |
| Web only | Fresh `GITHUB_WEBHOOK_SECRET` matching the production GitHub App |

The worker's shared GitHub configuration validator currently requires all
five App settings. Do not copy OAuth credentials into the worker. Leave
`GEMINI_API_KEY`, `DEPLOYGUARD_ML_URL` and `DEPLOYGUARD_ML_TOKEN` unset for
this rollout. Never expose secrets through `NEXT_PUBLIC_*`.

### Startup checks

Use `pnpm start` for Web. It loads the production environment with `@next/env`
and checks it before launching Next.js. Running `next start` directly bypasses
this check. Use an HTTPS origin without a path, query or credentials for
`AUTH_URL`. Generate a random `AUTH_SECRET` with at least 32 characters.
Local `pnpm --filter web dev` still supports HTTP and partial configuration.

Both services check the PostgreSQL URL and GitHub App settings, including
parsing the RSA signing key. Only Web requires OAuth and webhook secrets.
The worker checks the optional ML URL and token together before polling.
If startup fails, correct the named variables on that service and redeploy.
Never paste their values into logs. These checks validate format only.
Verify database connectivity, sign-in and webhook delivery separately.

## Rollout and checks

1. Provision persistent PostgreSQL. Verify the private hostname, TLS and backup
   settings, capacity and restore procedure before using sensitive data. Budget
   for up to ten pooled connections per running Node process plus migrations.
2. Configure Web and its HTTPS domain. Use that origin for `AUTH_URL` and
   the following paths in the two GitHub registrations.

   | Registration | Purpose | Path |
   | --- | --- | --- |
   | OAuth app | Login callback | `/api/auth/callback/github` |
   | GitHub App | Setup URL | `/api/github/install/callback` |
   | GitHub App | User authorization callback | `/api/github/authorize/callback` |
   | GitHub App | Signed webhook | `/api/webhooks/github` |

3. Deploy Web first. Confirm migration success, then require HTTP 200 from
   `/api/health`. This checks database connectivity. Verify schema readiness
   separately by signing in and opening the dashboard.
4. Deploy one Worker instance after migrations succeed. Use the same commit.
   Confirm that the process stays running. Enable the GitHub App webhook and
   connect a controlled repository through Settings. Follow the
   [walkthrough](controlled-walkthrough.md). A webhook 204 confirms intake.
   Check for a processed delivery and matching CI History row separately.
5. For later schema changes, maintain compatibility with the previous worker
   during rollout or pause it until migrations finish. If deployment fails,
   inspect the failing step before retrying. Roll back application code only
   to a schema-compatible release. Do not reset, seed or reverse production
   migrations automatically.

Monitor usage before leaving the worker running. Its three-second polling
interval may keep both compute and database active. A free allowance can run
out. The local webhook recovery script targets loopback and is excluded from
the hosted configuration.

## Local verification

From a clean checkout with a disposable database URL supplied privately,
run the following PowerShell commands from the repository root.

```powershell
pnpm install --frozen-lockfile
pnpm run build
pnpm --filter web exec prisma migrate status
```

The build fetches Google Fonts and needs outbound access. A fresh database
will show pending migrations until the Web pre-deploy step runs.

See Railway's [monorepo settings](https://docs.railway.com/deployments/monorepo),
[pre-deploy commands](https://docs.railway.com/deployments/pre-deploy-command),
[free plan limits](https://docs.railway.com/pricing/free-plan) and
[Railpack Node.js guide](https://railpack.com/languages/node/).
