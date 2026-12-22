# DeployGuard internal ML API v1

N1 validates eligibility requests. The [research baseline](../../docs/model-card.md)
is offline only. This service has no model loader, storage or GitHub access.
N2 provides a server-only [web client](../../apps/web/lib/services/ml-client.ts).
The [N4 webhook worker](../../docs/ci-prediction.md#webhook-worker-eligibility-n4)
calls it after eligible history commits. Existing reviews remain independent.
Restart the worker after changing its server environment. Assessment cards
show the latest stored status without making a live service request.

## Client verification

After installing the web workspace and the local service dependencies below,
run from the repository root with Node 22 and Python 3.13.

```powershell
pnpm --filter web exec vitest run tests/unit/ml-client.test.ts
.\services\ml-service\.venv\Scripts\python.exe services/ml-service/check_contract.py
```

The contract check starts Uvicorn on an ephemeral loopback port, generates a
temporary token, runs the real TypeScript client with synthetic inputs and
shuts the service down. It needs no database or local secrets.

For a separately running service, configure DEPLOYGUARD_ML_URL in the web
server environment as a canonical HTTPS origin on the trusted internal network
or http://127.0.0.1:8001 locally. Set DEPLOYGUARD_ML_TOKEN to the same secret
in both server processes. Leave both blank to disable the client.

The client rejects redirects, disables caching, caps replies at 4096 bytes
and applies a four-second deadline. A successful exchange (ok true) can
still have data.status unavailable. Client errors (ok false) return a
bounded reason without response bodies or credentials. Preserve deterministic
findings in both cases. No caller should infer a score from either state.

## Local setup

Run from the repository root with Python 3.13. Skip environment creation
and installation if already configured. HTTPX drives the in-process tests.

```powershell
Set-Location services/ml-service
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --only-binary=:all: -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m unittest -v
```

For a local session generate an ephemeral credential and start the factory.
Stop with Ctrl+C. Never print the credential or put it in a URL.

```powershell
$env:DEPLOYGUARD_ML_TOKEN = .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(32))"
.\.venv\Scripts\python.exe -m uvicorn app:create_app --factory --host 127.0.0.1 --port 8001 --no-access-log --no-proxy-headers --timeout-keep-alive 5
```

All routes require one Authorization header with the Bearer scheme and the
dedicated token. Startup rejects missing tokens and requires at least 32
printable ASCII characters without spaces. Keep the service on loopback.
For future deployment use private authenticated transport, manage the token
separately from browser and GitHub credentials and set upstream header,
body and request limits. Disable request logging that captures sensitive data.

## Contract

| Route | Meaning |
| --- | --- |
| GET /health | Process alive, independent of model eligibility |
| GET /model-info | Supported snapshot schema 1, null modelVersion and unavailable status |
| POST /predict | Validate one minimal snapshot projection and report eligibility |

Example JSON request from the [pre-run contract](../../docs/ci-prediction.md)

```json
{"schemaVersion":1,"attempt":1,"trigger":"push","cutoff":"2026-12-22T10:00:00.000Z"}
```

The trigger may also be pull_request. Use the immutable server receipt
cutoff with an explicit time zone. The future caller must authorize workspace
access and project only these four fields from a stored snapshot. Never send
IDs, logs, source, secrets, model paths or outcomes.

```json
{"apiVersion":1,"status":"unavailable","reason":"no_eligible_model"}
```

HTTP 200 means eligibility was checked. Positive schema or attempt numbers
other than 1 yield unsupported_schema or unsupported_attempt. Never infer
zero risk from unavailable. Do not retry an unchanged eligibility decision.

Authentication runs before body parsing (401). The prediction body must be
application/json (415), arrive within three seconds of reading (408) and fit
4096 bytes including streamed chunks (413). Invalid, missing and extra fields
return a generic 422 without echoing inputs. The caller must apply its own
timeout and preserve deterministic findings on any failure.
