import { createHmac, generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/webhooks/github/route";
import { prisma } from "@/lib/prisma";
import { getGitHubAppConfig } from "@/lib/github/config";
import { processNextWebhook } from "@/lib/services/webhook-worker";
import { syncRepository } from "@/lib/services/repository-sync.service";
import { smokeRepository } from "@/lib/dal/shadow";
import { getAssessments } from "@/lib/dal/assessments";
import { getModelAnalytics } from "@/lib/dal/model-analytics";
import { getOrCreateInvestigation, getSavedInvestigation } from "@/lib/dal/saved-investigations";
import { authenticateAs, createWorkspaceFixture } from "../helpers/fixtures";

vi.mock("@/lib/github/config", () => ({ getGitHubAppConfig: vi.fn() }));
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const secret = randomBytes(32).toString("hex");
const http = vi.fn<typeof fetch>();
const active = { id: 101, app_id: 123, target_type: "User", suspended_at: null,
  account: { id: 42, login: "dev", type: "User" } };
const repo = { id: 501, owner: { id: 42 }, name: "demo", full_name: "dev/demo",
  private: true, default_branch: "main", description: null };
const created_at = "2026-01-01T00:00:00Z";
const pr = { id: 22, number: 7, title: "Verified title", state: "open", merged: false, user: null,
  head: { ref: "feature", sha: "123" }, base: { ref: "main", sha: "456", repo: { id: 501 } },
  created_at, updated_at: created_at, additions: 2, deletions: 1, changed_files: 1 };
const run = { id: 44, run_attempt: 2, status: "completed", conclusion: "success",
  name: "CI", head_sha: "123", head_branch: null, created_at, updated_at: created_at, repository: { id: 501 } };
const pullEvent = { action: "opened", number: 7, pull_request: { ...pr, title: "Payload title" }, repository: repo };
const removed = { action: "removed", repositories_removed: [repo], repositories_added: [] };

beforeEach(async () => {
  vi.stubGlobal("fetch", http.mockReset());
  vi.stubEnv("GITHUB_WEBHOOK_SECRET", secret);
  vi.stubEnv("GITHUB_APP_ID", "123");
  vi.stubEnv("DEPLOYGUARD_ML_URL", "http://127.0.0.1:8001");
  vi.stubEnv("DEPLOYGUARD_ML_TOKEN", "a".repeat(32));
  vi.mocked(getGitHubAppConfig).mockReturnValue({
    privateKey, appId: "123", clientId: "fixture", slug: "fixture", clientSecret: "unused",
  });
  const { workspace, repository } = await createWorkspaceFixture("worker");
  const binding = await prisma.gitHubInstallation.create({ data: {
    workspaceId: workspace.id, installationId: "101", accountId: "42", accountLogin: "dev",
    accountType: "USER", lastVerifiedAt: new Date(), status: "ACTIVE",
  } });
  await prisma.repository.update({ where: { id: repository.id }, data: { githubId: "501", githubInstallationId: binding.id } });
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function send(event = "pull_request", fields: object = pullEvent, status = 204) {
  const deliveryId = randomUUID();
  const body = JSON.stringify({ installation: active, ...fields });
  const response = await POST(new Request("http://localhost/api/webhooks/github", {
    method: "POST", body, headers: {
      "content-type": "application/json", "x-github-event": event, "x-github-delivery": deliveryId,
      "x-hub-signature-256": "sha256=" + createHmac("sha256", secret).update(body).digest("hex"),
    },
  }));
  expect(response.status).toBe(status);
  return { deliveryId };
}

function respond(...items: unknown[]) {
  for (const item of items) http.mockResolvedValueOnce(item instanceof Response ? item : Response.json(item));
}
function grant(repositories = [repo], total_count = repositories.length) {
  respond(active, { token: "temporary", expires_at: new Date(Date.now() + 3600000).toISOString() },
    { total_count, repositories });
}

const smoke = { ...repo, name: "deploy-guard", full_name: smokeRepository, private: false };
const first = { ...run, run_attempt: 1, head_sha: "a".repeat(40), workflow_id: 77, event: "push",
  repository: smoke, run_started_at: created_at };
const jobs = { total_count: 1, jobs: [{ id: 1, run_id: first.id, run_attempt: 1,
  head_sha: first.head_sha, status: "completed", started_at: "2026-01-01T00:00:05Z" }] };

async function shadowRequest() {
  const workflow_run = { ...first, status: "queued", conclusion: null, run_started_at: null };
  return send("workflow_run", { action: "requested", workflow_run, repository: smoke });
}

const queued = { ...first, repository: repo, status: "queued", conclusion: null, run_started_at: null };
const requested = { action: "requested", repository: repo, workflow_run: queued };
const unavailable = { apiVersion: 1, status: "unavailable", reason: "no_eligible_model" };

it("traces one signed workflow request through failure, saved investigation and review", async () => {
  const user = await prisma.user.findFirstOrThrow();
  const repository = await prisma.repository.findFirstOrThrow();
  const workspaceId = repository.workspaceId;
  await prisma.workspace.update({ where: { id: workspaceId }, data: { personalOwnerId: user.id } });
  authenticateAs(user);
  const selection = { repositoryId: repository.id, githubRunId: String(queued.id), attempt: 1 };
  const review = async () => (await getAssessments(workspaceId)).items[0];

  grant();
  respond([], { workflow_runs: [] });
  expect(await syncRepository(workspaceId, repository.id)).toMatchObject({ status: "success" });
  expect(await getAssessments(workspaceId)).toMatchObject({ total: 0, items: [] });

  await send("workflow_run", requested);
  grant();
  respond(queued, unavailable);
  await processNextWebhook();
  const before = await review();
  expect(before).toMatchObject({ githubRunId: selection.githubRunId, attempt: 1,
    report: { severity: "unknown" }, prediction: { label: "Unavailable" },
    workflow: { status: "QUEUED", conclusion: null, investigation: null } });

  const failure = { ...first, repository: repo, conclusion: "failure",
    updated_at: "2026-01-01T00:05:00Z" };
  await send("workflow_run", { action: "completed", repository: repo, workflow_run: failure });
  grant();
  respond(failure);
  await processNextWebhook();
  expect((await review()).workflow).toEqual({
    status: "COMPLETED", conclusion: "FAILURE", investigation: "Not started",
  });
  expect(await prisma.investigation.count()).toBe(0);

  grant();
  respond(failure, { total_count: 1, jobs: [{ ...jobs.jobs[0], conclusion: "failure",
    steps: [{ number: 1, status: "completed", conclusion: "failure", name: "Test" }] }] },
    new Response(null, { status: 403 }));
  const saved = await getOrCreateInvestigation(selection);
  expect(saved).toMatchObject({ status: "limited", jobs: { status: "complete" },
    log: { status: "unavailable" }, report: { category: "unknown", limitations: ["log_unavailable"] } });
  const calls = http.mock.calls.length;
  expect(await getSavedInvestigation(selection)).toEqual(saved);
  expect(await review()).toMatchObject({ id: before.id, report: before.report, prediction: before.prediction,
    workflow: { conclusion: "FAILURE", investigation: "Limited report saved" } });
  expect((await getModelAnalytics(workspaceId, {})).counts).toEqual({
    total: 1, checked: 1, unavailable: 1, errors: 0, outcomes: 1, pairs: 0,
  });
  expect(http).toHaveBeenCalledTimes(calls);
});

it("checks the original queued snapshot once despite duplicate requests", async () => {
  await send("workflow_run", requested);
  await send("workflow_run", requested);
  grant();
  respond(queued, unavailable);
  await processNextWebhook();
  const snapshot = await prisma.featureSnapshot.findFirstOrThrow();
  expect(await prisma.prediction.findMany()).toMatchObject([{
    snapshotId: snapshot.id, evaluationAttempt: 1, status: "UNAVAILABLE",
    reason: "no_eligible_model", probability: null,
  }]);
  expect(JSON.parse(String(http.mock.calls.at(-1)?.[1]?.body))).toEqual({
    schemaVersion: 1, trigger: "push", attempt: 1, cutoff: snapshot.cutoff.toISOString(),
  });
  grant();
  respond(queued);
  await processNextWebhook();
  expect(http.mock.calls.filter(([url]) => String(url).endsWith("/predict"))).toHaveLength(1);
});

it("bounds service retries without consuming webhook retries or losing rule findings", async () => {
  await send("workflow_run", requested);
  grant();
  respond(queued, new Response(null, { status: 503 }));
  http.mockRejectedValueOnce(new Error("offline"));
  await processNextWebhook();
  expect(await prisma.prediction.findMany({ orderBy: { evaluationAttempt: "asc" } })).toMatchObject([
    { evaluationAttempt: 1, status: "ERROR", reason: "http_error" },
    { evaluationAttempt: 2, status: "ERROR", reason: "unreachable" },
  ]);
  expect(await prisma.webhookDelivery.findFirst()).toMatchObject({ status: "PROCESSED", attempts: 1 });
  expect(await prisma.riskAssessment.count()).toBe(1);
  expect(await processNextWebhook()).toBe(false);
});

it("keeps both attempts when a transient failure recovers", async () => {
  await send("workflow_run", requested);
  grant();
  respond(queued, new Response(null, { status: 502 }), unavailable);
  await processNextWebhook();
  expect(await prisma.prediction.findMany({ orderBy: { evaluationAttempt: "asc" } })).toMatchObject([
    { evaluationAttempt: 1, status: "ERROR", reason: "http_error" },
    { evaluationAttempt: 2, status: "UNAVAILABLE", reason: "no_eligible_model" },
  ]);
});

it("does not retry against a service's Retry-After instruction", async () => {
  await send("workflow_run", requested);
  grant();
  respond(queued, new Response(null, { status: 503, headers: { "Retry-After": "120" } }));
  await processNextWebhook();
  expect(await prisma.prediction.findMany()).toMatchObject([{ reason: "http_error" }]);
  expect(http).toHaveBeenCalledTimes(5);
});

it("records missing configuration locally without sending snapshot data", async () => {
  vi.stubEnv("DEPLOYGUARD_ML_URL", "");
  vi.stubEnv("DEPLOYGUARD_ML_TOKEN", "");
  await send("workflow_run", requested);
  grant();
  respond(queued);
  await processNextWebhook();
  expect(await prisma.prediction.findMany()).toMatchObject([{ reason: "not_configured" }]);
  expect(http).toHaveBeenCalledTimes(4);
});

it("discards a result if installation access changes during the request", async () => {
  await send("workflow_run", requested);
  grant();
  respond(queued);
  http.mockImplementationOnce(async () => {
    await prisma.repository.updateMany({ data: { githubInstallationId: null } });
    return Response.json(unavailable);
  });
  await processNextWebhook();
  expect(http).toHaveBeenCalledTimes(5);
  expect(await prisma.prediction.count()).toBe(0);
  expect(await prisma.riskAssessment.count()).toBe(1);
});

it("discards a late response when a completion arrives before history refresh", async () => {
  await send("workflow_run", requested);
  grant();
  respond(queued);
  http.mockImplementationOnce(async () => {
    await send("workflow_run", { action: "completed", repository: repo,
      workflow_run: { ...first, repository: repo } });
    return Response.json(unavailable);
  });
  await processNextWebhook();
  expect(await prisma.webhookDelivery.count({ where: { action: "completed" } })).toBe(1);
  expect(await prisma.prediction.count()).toBe(0);
});

it.each([{ workflow_id: 78 }, { run_started_at: created_at }, { status: "in_progress" }])(
  "skips a changed or started workflow %o", async change => {
    await send("workflow_run", requested);
    grant();
    respond({ ...queued, ...change });
    await processNextWebhook();
    expect(http).toHaveBeenCalledTimes(4);
    expect(await prisma.prediction.count()).toBe(0);
    expect(await prisma.webhookDelivery.findFirst()).toMatchObject({ status: "PROCESSED" });
  },
);

const revision = { ...pr, head: { ...pr.head, sha: first.head_sha },
  base: { ...pr.base, sha: "b".repeat(40) } };
const file = { filename: ".github/workflows/build.yml", status: "modified",
  additions: 2, deletions: 1, patch: "private patch" };

async function requestReview(id: number, linked = revision) {
  return send("workflow_run", { action: "requested", repository: repo, workflow_run: {
    ...first, repository: repo, id, event: "pull_request", status: "queued",
    conclusion: null, pull_requests: [linked],
  } });
}

it("uses only committed exact-revision flags and never backfills the earlier request", async () => {
  const origin = await send("pull_request", { ...pullEvent, pull_request: revision });
  await requestReview(70);
  grant();
  respond(revision, revision, [file], revision);
  await processNextWebhook();
  const evidence = await prisma.pullEvidence.findFirstOrThrow();
  expect(evidence).toMatchObject({ ...origin, ci: true, dependencies: false, coverage: "complete" });
  expect(JSON.stringify(evidence)).not.toContain(file.filename);
  expect(JSON.stringify(evidence)).not.toContain(file.patch);
  await requestReview(71);
  await requestReview(72, { ...revision, base: { ...revision.base, sha: "c".repeat(40) } });
  const snapshots = await prisma.featureSnapshot.findMany({
    orderBy: { githubRunId: "asc" }, include: { assessment: true },
  });
  expect(snapshots).toMatchObject([
    { githubRunId: "70", coverage: "partial", ci: null },
    { githubRunId: "71", coverage: "complete", ci: true, evidenceDelivery: origin.deliveryId,
      assessment: { severity: "medium" } },
    { githubRunId: "72", coverage: "unavailable", ci: null },
  ]);
  await expect(prisma.pullEvidence.update({ where: origin, data: { ci: false } })).rejects.toThrow();
});

it("preserves PR sync when pagination races a branch update", async () => {
  const where = await send("pull_request", { ...pullEvent, pull_request: revision });
  grant();
  respond(revision, revision, [file], { ...revision, head: { ...revision.head, sha: "d".repeat(40) } });
  await processNextWebhook();
  expect(await prisma.webhookDelivery.findUniqueOrThrow({ where })).toMatchObject({ status: "PROCESSED" });
  expect(await prisma.pullEvidence.count()).toBe(0);
  expect(await prisma.pullRequest.count()).toBe(1);
});

it("counts verified first attempts once, excluding other workflows, reruns and nonbinary outcomes", async () => {
  for (const fields of [{ id: 61 }, { id: 61 }, { id: 62, conclusion: "failure" },
    { id: 63, workflow_id: 99 }, { id: 64, run_attempt: 2 }, { id: 65, conclusion: "cancelled" }]) {
    const result = { ...first, repository: repo, ...fields };
    await send("workflow_run", { action: "completed", workflow_run: result, repository: repo });
    grant();
    respond(result);
    await processNextWebhook();
  }
  expect(await prisma.workflowEvidence.count()).toBe(3);
  await requestReview(66);
  const snapshot = await prisma.featureSnapshot.findFirstOrThrow();
  expect(snapshot).toMatchObject({ priorRuns: 2, failureRate: 0.5 });
});

it("separates committed readiness from the verified outcome and preserves both on replay", async () => {
  await prisma.repository.updateMany({ data: { fullName: smokeRepository, isPrivate: false } });
  await shadowRequest();
  const before = await prisma.shadowDecision.findFirstOrThrow({
    include: { assessment: { include: { snapshot: true } }, outcome: true },
  });
  expect(before.version).toBe(1);
  expect(before.readyAt.getTime()).toBeGreaterThanOrEqual(before.assessment.snapshot.cutoff.getTime());
  expect(before.outcome).toBeNull();
  grant([smoke]);
  respond(first, jobs);
  expect(await processNextWebhook()).toBe(true);
  const outcome = await prisma.shadowOutcome.findFirstOrThrow();
  expect(outcome).toMatchObject({ snapshotId: before.snapshotId, conclusion: "SUCCESS",
    firstJobAt: new Date(jobs.jobs[0].started_at) });
  expect(http.mock.calls[4][0]).toContain("/actions/runs/44/attempts/1/jobs?per_page=100");
  await shadowRequest();
  grant([smoke]);
  respond(first);
  await processNextWebhook();
  expect(await prisma.shadowDecision.findMany()).toMatchObject([{ readyAt: before.readyAt }]);
  expect(await prisma.shadowOutcome.findMany()).toEqual([outcome]);
  await expect(prisma.shadowOutcome.update({ where: { snapshotId: before.snapshotId },
    data: { conclusion: "FAILURE" } })).rejects.toThrow();
});

it("keeps incomplete job evidence pending without failing normal ingestion", async () => {
  await prisma.repository.updateMany({ data: { fullName: smokeRepository, isPrivate: false } });
  const where = await shadowRequest();
  grant([smoke]);
  respond(first, { ...jobs, total_count: 2 });
  await processNextWebhook();
  expect(await prisma.webhookDelivery.findUniqueOrThrow({ where })).toMatchObject({ status: "PROCESSED" });
  expect(await prisma.shadowDecision.count()).toBe(1);
  expect(await prisma.shadowOutcome.count()).toBe(0);
});

it("never enrolls a private repository with the same name", async () => {
  await prisma.repository.updateMany({ data: { fullName: smokeRepository, isPrivate: true } });
  await shadowRequest();
  expect(await prisma.featureSnapshot.count()).toBe(1);
  expect(await prisma.shadowDecision.count()).toBe(0);
});

it("claims once across workers, fetches the exact PR and leaves coverage dates alone", async () => {
  const where = await send();
  grant();
  respond(pr);
  const claims = await Promise.all([processNextWebhook(), processNextWebhook()]);
  expect(claims.sort()).toEqual([false, true]);
  expect(http).toHaveBeenCalledTimes(4);
  expect(http.mock.calls[3][0]).toBe("https://api.github.com/repos/dev/demo/pulls/7");
  expect(JSON.parse(String(http.mock.calls[1][1]?.body)).repository_ids).toEqual([501]);
  expect(await prisma.pullRequest.findMany()).toMatchObject([{ title: "Verified title" }]);
  expect(await prisma.webhookDelivery.findUnique({ where })).toMatchObject({ status: "PROCESSED", attempts: 1 });
  expect(await prisma.repository.findFirst()).toMatchObject({ pullRequestsSyncedAt: null, workflowRunsSyncedAt: null });
});

it("loads a specific run attempt", async () => {
  await send("workflow_run", { action: "completed", workflow_run: run, repository: repo });
  grant();
  respond(run);
  await processNextWebhook();
  expect(http.mock.calls[3][0]).toBe("https://api.github.com/repos/dev/demo/actions/runs/44/attempts/2");
  expect(await prisma.workflowRun.findMany()).toMatchObject([{ attempt: 2, conclusion: "SUCCESS" }]);
});

it("reconciles removal and cancels outstanding work without deleting history", async () => {
  await send("installation_repositories", removed);
  const where = await send();
  await prisma.webhookDelivery.update({ where, data: { availableAt: new Date(Date.now() + 60000) } });
  grant([]);
  await processNextWebhook();
  expect((await prisma.repository.findFirstOrThrow()).githubInstallationId).toBeNull();
  expect(await prisma.webhookDelivery.findUnique({ where })).toMatchObject({ status: "CANCELLED" });
});

it("retains grants when a delayed removal is contradicted by GitHub", async () => {
  await send("installation_repositories", removed);
  grant();
  await processNextWebhook();
  expect((await prisma.repository.findFirstOrThrow()).githubInstallationId).not.toBeNull();
  expect((await prisma.webhookDelivery.findFirstOrThrow()).status).toBe("PROCESSED");
});

it("never unlinks on an incomplete grant page", async () => {
  await send("installation_repositories", removed);
  grant([], 1);
  await processNextWebhook();
  expect((await prisma.repository.findFirstOrThrow()).githubInstallationId).not.toBeNull();
  expect((await prisma.webhookDelivery.findFirstOrThrow()).status).toBe("FAILED");
});

it("verifies suspension, recovery and confirmed deletion against the provider", async () => {
  await send("installation", { action: "suspend" });
  respond({ ...active, suspended_at: created_at });
  await processNextWebhook();
  expect((await prisma.gitHubInstallation.findFirstOrThrow()).status).toBe("SUSPENDED");
  await send("installation", { action: "unsuspend" });
  grant();
  await processNextWebhook();
  expect((await prisma.gitHubInstallation.findFirstOrThrow()).status).toBe("ACTIVE");
  await send("installation", { action: "deleted" });
  respond(new Response(null, { status: 404 }), { id: 123, slug: "fixture" }, []);
  await processNextWebhook();
  expect((await prisma.gitHubInstallation.findFirstOrThrow()).status).toBe("REVOKED");
});

it("denies other apps and unbound installations", async () => {
  await send("installation", { action: "deleted", installation: { ...active, app_id: 888 } }, 400);
  await send("installation", { action: "deleted", installation: { ...active, id: 999 } }, 403);
  expect(await processNextWebhook()).toBe(false);
});

it("cancels an unlinked receipt without calling GitHub", async () => {
  await send();
  await prisma.repository.updateMany({ data: { githubInstallationId: null } });
  await processNextWebhook();
  expect(http).not.toHaveBeenCalled();
  expect((await prisma.webhookDelivery.findFirstOrThrow()).status).toBe("CANCELLED");
});

it("rejects a changed identity and never saves the response", async () => {
  await send();
  grant();
  respond({ ...pr, id: 77 });
  await processNextWebhook();
  expect((await prisma.webhookDelivery.findFirstOrThrow()).status).toBe("FAILED");
  expect(await prisma.pullRequest.count()).toBe(0);
});

it("defers a rate-limited receipt, reclaims a crashed lease and stops after three tries", async () => {
  const where = await send();
  respond(new Response(null, { status: 429, headers: { "retry-after": "120" } }));
  const start = Date.now();
  await processNextWebhook();
  const receipt = await prisma.webhookDelivery.findUniqueOrThrow({ where });
  expect(receipt.availableAt.getTime()).toBeGreaterThanOrEqual(start + 120000);
  expect(await processNextWebhook()).toBe(false);
  for (let attempt = 2; attempt <= 3; attempt++) {
    await prisma.webhookDelivery.update({ where, data: { status: "PROCESSING", availableAt: new Date(0) } });
    respond(new Response(null, { status: 503 }));
    await processNextWebhook();
  }
  expect(await prisma.webhookDelivery.findUnique({ where })).toMatchObject({ status: "FAILED", attempts: 3 });
});

it("rolls back writes when a lease expires during the fetch", async () => {
  const where = await send();
  grant();
  http.mockImplementationOnce(async () => {
    await prisma.webhookDelivery.update({ where, data: { availableAt: new Date(0) } });
    return Response.json(pr);
  });
  await processNextWebhook();
  expect(await prisma.pullRequest.count()).toBe(0);
  grant();
  respond(pr);
  await processNextWebhook();
  expect(await prisma.webhookDelivery.findUnique({ where })).toMatchObject({ attempts: 2, status: "PROCESSED" });
});

it("defers lagging provider data and succeeds when GitHub catches up", async () => {
  const updated_at = "2026-01-01T00:01:00Z";
  const where = await send("pull_request", { ...pullEvent, pull_request: { ...pr, updated_at } });
  grant();
  respond(pr);
  await processNextWebhook();
  expect((await prisma.webhookDelivery.findUniqueOrThrow({ where })).status).toBe("PENDING");
  expect(await prisma.pullRequest.count()).toBe(0);
  await prisma.webhookDelivery.update({ where, data: { availableAt: new Date(0) } });
  grant();
  respond({ ...pr, updated_at });
  await processNextWebhook();
  expect((await prisma.pullRequest.findFirstOrThrow()).githubUpdatedAt).toEqual(new Date(updated_at));
});

it("rejects a receipt whose repository belongs to another workspace", async () => {
  const where = await send();
  const other = await createWorkspaceFixture("foreign");
  await prisma.webhookDelivery.update({ where, data: { repositoryId: other.repository.id } });
  await processNextWebhook();
  expect(http).not.toHaveBeenCalled();
  expect((await prisma.webhookDelivery.findUniqueOrThrow({ where })).status).toBe("CANCELLED");
});

it("checks the binding again after the last network call", async () => {
  const where = await send();
  grant();
  http.mockImplementationOnce(async () => {
    await prisma.gitHubInstallation.updateMany({ data: { status: "REVOKED" } });
    return Response.json(pr);
  });
  await processNextWebhook();
  expect(await prisma.pullRequest.count()).toBe(0);
  expect((await prisma.webhookDelivery.findUniqueOrThrow({ where })).status).toBe("CANCELLED");
});

it("processes a manual retry after the automatic budget is exhausted", async () => {
  const where = await send();
  await prisma.webhookDelivery.update({ where, data: { attempts: 3, manualRetries: 1 } });
  grant();
  respond(pr);
  await processNextWebhook();
  expect(await prisma.webhookDelivery.findUnique({ where })).toMatchObject({
    attempts: 4, manualRetries: 1, status: "PROCESSED", failureCode: null,
  });
});

it("honors rate limits after a manual attempt without starting another automatic retry", async () => {
  const where = await send();
  await prisma.webhookDelivery.update({ where, data: { attempts: 1, manualRetries: 1 } });
  const start = Date.now();
  respond(new Response(null, { status: 429, headers: { "retry-after": "120" } }));
  await processNextWebhook();
  const result = await prisma.webhookDelivery.findUniqueOrThrow({ where });
  expect(result).toMatchObject({ status: "FAILED", attempts: 2, failureCode: "RATE_LIMIT" });
  expect(result.availableAt.getTime()).toBeGreaterThanOrEqual(start + 120000);
});

it("marks an abandoned final lease failed without consuming a manual retry", async () => {
  const where = await send();
  await prisma.webhookDelivery.update({ where, data: { attempts: 3, status: "PROCESSING", availableAt: new Date(0) } });
  await processNextWebhook();
  expect(http).not.toHaveBeenCalled();
  expect(await prisma.webhookDelivery.findUnique({ where })).toMatchObject({
    attempts: 3, manualRetries: 0, status: "FAILED", failureCode: "EXPIRED",
  });
});
