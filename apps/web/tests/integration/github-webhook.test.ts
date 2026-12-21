import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/webhooks/github/route";
import { maxWebhookBytes } from "@/lib/github/webhook";
import { prisma } from "@/lib/prisma";
import * as rules from "@/lib/ci/rules";
import { createWorkspaceFixture } from "../helpers/fixtures";

const secret = randomBytes(32).toString("hex");
const url = "http://localhost/api/webhooks/github";
const envelope = { installation: { id: 101 }, repository: { id: 501, owner: { id: 42 } } };
const pull = { ...envelope, action: "opened", number: 7,
  pull_request: { id: 22, number: 7, base: { repo: { id: 501 } }, head: { repo: { id: 777 } } } };
const run = { ...envelope, action: "completed", workflow_run: { id: 123, run_attempt: 1, repository: { id: 501 } } };

beforeEach(() => vi.stubEnv("GITHUB_WEBHOOK_SECRET", secret));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function sign(body: string | Uint8Array) {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

function request(body: string, event = "pull_request", overrides: Record<string, string> = {}) {
  return new Request(url, { method: "POST", body, headers: {
    "content-type": "application/json; charset=utf-8", "x-github-event": event,
    "x-github-delivery": randomUUID(), "x-hub-signature-256": sign(body), ...overrides,
  } });
}

async function setup(key = "one", installationId = "101") {
  const { workspace, repository } = await createWorkspaceFixture(key);
  const binding = await prisma.gitHubInstallation.create({ data: {
    workspaceId: workspace.id, installationId, accountId: "42", accountLogin: "fixture",
    accountType: "USER", lastVerifiedAt: new Date(), status: "ACTIVE",
  } });
  await prisma.repository.update({ where: { id: repository.id },
    data: { githubId: "501", githubInstallationId: binding.id } });
  return { binding, repository };
}

const baseSha = "b".repeat(40);
const headSha = "a".repeat(40);
const linked = { ...pull.pull_request, base: { ...pull.pull_request.base, sha: baseSha },
  head: { ...pull.pull_request.head, sha: headSha } };
const totals = { ...pull, pull_request: { ...linked, changed_files: 3, additions: 400, deletions: 100 } };
const queued = { ...run.workflow_run, workflow_id: 55, event: "pull_request", status: "queued",
  conclusion: null, head_sha: headSha, pull_requests: [linked] };

function observe(fields: Record<string, unknown> = {}) {
  return POST(request(JSON.stringify({ ...envelope, action: "requested",
    workflow_run: { ...queued, ...fields } }), "workflow_run"));
}

it("seals matching signed totals and a single assessment across concurrent requests and receipt expiry", async () => {
  const { repository } = await setup();
  expect((await POST(request(JSON.stringify(totals)))).status).toBe(204);
  const responses = await Promise.all([observe(), observe()]);
  expect(responses.map(r => r.status)).toEqual([204, 204]);
  const snapshot = await prisma.featureSnapshot.findFirstOrThrow({ include: { assessment: true } });
  expect(snapshot).toMatchObject({
    repositoryId: repository.id, githubRunId: "123", attempt: 1, workflowId: "55",
    pullNumber: 7, pullHeadSha: headSha, pullBaseSha: baseSha, headSha, schemaVersion: 1,
    coverage: "partial", churn: BigInt(500), filesChanged: 3, ci: null, priorRuns: null,
    assessment: { stage: "PRE_RUN", ruleVersion: 1, severity: "medium",
      findings: [{ id: "LARGE_CHURN" }, { id: "INCOMPLETE_EVIDENCE" }] },
  });
  const receipt = await prisma.webhookDelivery.findUniqueOrThrow({ where: { deliveryId: snapshot.requestDelivery } });
  expect(snapshot.cutoff).toEqual(receipt.receivedAt);
  expect(snapshot.evidenceDelivery).toBeTruthy();
  await prisma.webhookDelivery.deleteMany({ where: { repositoryId: repository.id } });
  expect((await observe()).status).toBe(204);
  expect(await prisma.featureSnapshot.findMany({ include: { assessment: true } })).toEqual([snapshot]);
  await expect(prisma.featureSnapshot.update({ where: { id: snapshot.id }, data: { churn: 0 } })).rejects.toThrow();
  await expect(prisma.riskAssessment.delete({ where: { snapshotId: snapshot.id } })).rejects.toThrow();
  await prisma.repository.delete({ where: { id: repository.id } });
  expect(await prisma.riskAssessment.count()).toBe(0);
});

it("keeps late, mismatched and ambiguous PR evidence out of pre-run assessments", async () => {
  await setup();
  expect((await observe()).status).toBe(204);
  await POST(request(JSON.stringify(totals)));
  await observe({ id: 124, head_sha: baseSha });
  await observe({ id: 125, pull_requests: [linked, linked] });
  await observe({ id: 126, event: "push" });
  await observe({ id: 127, pull_requests: [{ ...linked, base: { ...linked.base, sha: headSha } }] });
  const rows = await prisma.featureSnapshot.findMany({ include: { assessment: true } });
  expect(rows).toHaveLength(5);
  for (const row of rows) expect(row).toMatchObject({
    coverage: "unavailable", churn: null, evidenceDelivery: null, assessment: { severity: "unknown" },
  });
});

it("does not snapshot late requests, reruns, invalid contexts or unauthorized repositories", async () => {
  expect((await observe()).status).toBe(403);
  await setup();
  await POST(request(JSON.stringify(run), "workflow_run"));
  for (const fields of [{}, { id: 124, run_attempt: 2 }, { id: 125, event: "schedule" },
    { id: 126, conclusion: "failure" }, { id: 127, status: "in_progress" }, { id: 128, head_sha: "bad" }]) {
    expect((await observe(fields)).status).toBe(204);
  }
  expect(await prisma.featureSnapshot.count()).toBe(0);
});

it("isolates identical provider IDs across installations and workspace repositories", async () => {
  await setup();
  await POST(request(JSON.stringify(totals)));
  const second = await setup("second-tenant", "102");
  const payload = { ...envelope, installation: { id: 102 }, action: "requested", workflow_run: queued };
  expect((await POST(request(JSON.stringify(payload), "workflow_run"))).status).toBe(204);
  expect(await prisma.featureSnapshot.findFirstOrThrow()).toMatchObject({
    repositoryId: second.repository.id, evidenceDelivery: null, coverage: "unavailable",
  });
});

it("rolls back the receipt and snapshot on a rejected assessment and accepts the same delivery on retry", async () => {
  await setup();
  const deliveryId = randomUUID();
  const body = JSON.stringify({ ...envelope, action: "requested", workflow_run: queued });
  const send = () => POST(request(body, "workflow_run", { "x-github-delivery": deliveryId }));
  const original = rules.assessPreRun;
  // Inject an unsupported stage to exercise the real PostgreSQL CHECK constraint.
  const fault = vi.spyOn(rules, "assessPreRun").mockImplementationOnce(features => {
    const result = original(features);
    Object.defineProperty(result, "stage", { value: "INVALID" });
    return result;
  });
  expect((await send()).status).toBe(503);
  expect(fault).toHaveBeenCalledOnce();
  expect(await prisma.webhookDelivery.count()).toBe(0);
  expect(await prisma.featureSnapshot.count()).toBe(0);
  expect(await prisma.riskAssessment.count()).toBe(0);
  fault.mockRestore();
  expect((await send()).status).toBe(204);
  expect(await prisma.featureSnapshot.findMany()).toMatchObject([{ requestDelivery: deliveryId }]);
  expect(await prisma.riskAssessment.count()).toBe(1);
});

it("replays the stored v1 inputs after completion without using the outcome or later PR totals", async () => {
  await setup();
  const sendTotals = (additions: number) => POST(request(JSON.stringify({
    ...totals, pull_request: { ...totals.pull_request, additions },
  })));
  expect((await sendTotals(399)).status).toBe(204);
  expect((await observe()).status).toBe(204);
  const read = () => prisma.featureSnapshot.findFirstOrThrow({ include: { assessment: true } });
  const before = await read();
  expect((await sendTotals(900)).status).toBe(204);
  expect((await POST(request(JSON.stringify(run), "workflow_run"))).status).toBe(204);
  expect((await observe()).status).toBe(204);
  const stored = await read();
  expect(stored).toEqual(before);
  expect(stored.churn).toBe(BigInt(499));
  const { schemaVersion, coverage, ci, dependencies, churn } = stored;
  if (schemaVersion !== 1 || coverage !== "partial") throw new Error("Unexpected stored schema");
  const replay = rules.assessPreRun({ schemaVersion, coverage, ci, dependencies, churn: Number(churn) });
  expect(stored.assessment).toMatchObject({
    ruleVersion: replay.ruleVersion, severity: "unknown", stage: replay.stage, findings: replay.findings,
  });
});

it("does not seal a request older than a queued run already imported by manual sync", async () => {
  const { repository } = await setup();
  await prisma.workflowRun.create({ data: {
    repositoryId: repository.id, githubRunId: "123", attempt: 1, status: "QUEUED",
    workflowName: "CI", headSha, githubUpdatedAt: new Date("2026-01-02T00:00:00Z"),
  } });
  expect((await observe({ updated_at: "2026-01-01T00:00:00Z" })).status).toBe(204);
  expect(await prisma.webhookDelivery.findFirstOrThrow()).toMatchObject({ status: "STALE" });
  expect(await prisma.featureSnapshot.count()).toBe(0);
});

it("rejects future-dated PR evidence and does not convert missing history to zero", async () => {
  const { repository } = await setup();
  await POST(request(JSON.stringify(totals)));
  await prisma.webhookDelivery.updateMany({ where: { repositoryId: repository.id },
    data: { receivedAt: new Date("2099-01-01T00:00:00Z") } });
  expect((await observe()).status).toBe(204);
  expect(await prisma.featureSnapshot.findFirstOrThrow()).toMatchObject({
    evidenceDelivery: null, coverage: "unavailable", churn: null, priorRuns: null, failureRate: null,
  });
});

it("excludes future, foreign-installation and target evidence from a new snapshot", async () => {
  const { repository } = await setup();
  const scope = { repositoryId: repository.id, installationId: "101" };
  const future = new Date("2099-01-01T00:00:00Z");
  const files = { ...scope, githubId: "22", number: 7, baseSha, headSha, schemaVersion: 1,
    coverage: "complete", ci: true, tests: false, config: false, dependencies: false,
    totalFiles: 3, additions: 400, deletions: 100 };
  await prisma.pullEvidence.createMany({ data: [
    { ...files, deliveryId: randomUUID(), recordedAt: future },
    { ...files, deliveryId: randomUUID(), installationId: "999" },
  ] });
  const history = { ...scope, headSha, workflowId: "55", conclusion: "FAILURE" as const };
  await prisma.workflowEvidence.createMany({ data: [
    { ...history, githubRunId: "121", recordedAt: future },
    { ...history, githubRunId: "122", installationId: "999" },
    { ...history, githubRunId: "123", workflowId: "56" },
  ] });
  expect((await observe({ workflow_id: 56 })).status).toBe(204);
  expect(await prisma.featureSnapshot.count()).toBe(0);
  expect((await observe({ id: 124 })).status).toBe(204);
  expect(await prisma.featureSnapshot.findFirstOrThrow()).toMatchObject({
    coverage: "unavailable", ci: null, priorRuns: null, failureRate: null,
  });
});

it("records only receipt metadata without changing repository history", async () => {
  await setup();
  const before = await prisma.repository.findMany();
  for (const [event, payload] of [["pull_request", pull], ["workflow_run", run]] as const) {
    const response = await POST(request(JSON.stringify(payload), event));
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
  }
  expect(await prisma.repository.findMany()).toEqual(before);
  expect(await prisma.repositorySyncJob.count()).toBe(0);
  expect(await prisma.pullRequest.count()).toBe(0);
  expect(await prisma.workflowRun.count()).toBe(0);
  const receipts = await prisma.webhookDelivery.findMany({ orderBy: { event: "asc" } });
  expect(receipts).toMatchObject([
    { event: "pull_request", resourceId: "22", pullNumber: 7, runAttempt: null, status: "PENDING" },
    { event: "workflow_run", resourceId: "123", pullNumber: null, runAttempt: 1, status: "PENDING" },
  ]);
  expect(receipts[0]).not.toHaveProperty("payload");
});

it("verifies exact UTF-8 bytes and permits a signed ping without an installation", async () => {
  const body = JSON.stringify({ zen: "Hello 🌱" }, null, 2);
  const lookup = vi.spyOn(prisma, "$transaction");
  expect((await POST(request(body, "ping"))).status).toBe(204);
  expect((await POST(request(body + "\n", "ping", { "x-hub-signature-256": sign(body) }))).status).toBe(401);
  expect(lookup).not.toHaveBeenCalled();
});

it("fails closed when the dedicated secret is missing", async () => {
  vi.stubEnv("GITHUB_WEBHOOK_SECRET", undefined);
  expect((await POST(request(JSON.stringify(pull)))).status).toBe(503);
});

it("rejects signed invalid UTF-8 even inside an otherwise valid JSON string", async () => {
  const bytes = Buffer.concat([Buffer.from('{"zen":"'), Buffer.from([0xff]), Buffer.from('"}')]);
  const headers = request("", "ping", { "x-hub-signature-256": sign(bytes) }).headers;
  expect((await POST(new Request(url, { method: "POST", body: bytes, headers }))).status).toBe(400);
});

it("rejects missing, malformed and incorrect signatures before JSON parsing or lookup", async () => {
  const lookup = vi.spyOn(prisma, "$transaction");
  for (const signature of ["", "sha1=abc", "sha256=abc", "sha256=" + "z".repeat(64), sign("other")]) {
    expect((await POST(request("{", "pull_request", { "x-hub-signature-256": signature }))).status).toBe(401);
  }
  expect(lookup).not.toHaveBeenCalled();
});

it("rejects malformed JSON, event confusion, invalid delivery IDs and inconsistent payloads before lookup", async () => {
  const lookup = vi.spyOn(prisma, "$transaction");
  const body = JSON.stringify(pull);
  for (const req of [
    request("{"), request(body, "push"), request(body, "workflow_run"), request(body, "ping"),
    request(body, "pull_request", { "x-github-delivery": "invalid" }),
    request(JSON.stringify({ ...pull, action: "unsupported" })),
    request(JSON.stringify({ ...pull, number: 9 })),
    request(JSON.stringify({ ...pull, installation: undefined })),
    request(JSON.stringify({ ...pull, installation: { id: 0 } })),
    request(JSON.stringify({ ...pull, repository: { ...pull.repository, id: 999 } })),
    request(JSON.stringify({ ...run, workflow_run: { ...run.workflow_run, repository: { id: 999 } } }), "workflow_run"),
  ]) expect((await POST(req)).status).toBe(400);
  expect(lookup).not.toHaveBeenCalled();
});

it("rejects other media types, excessive declared sizes and oversized streams", async () => {
  const body = JSON.stringify(pull);
  expect((await POST(request(body, "pull_request", { "content-type": "text/plain" }))).status).toBe(415);
  expect((await POST(request(body, "pull_request", { "content-length": String(maxWebhookBytes + 1) }))).status).toBe(413);
  expect((await POST(request("x".repeat(maxWebhookBytes + 1)))).status).toBe(413);
});

it.each(["REVOKED", "SUSPENDED"] as const)("denies a %s installation", async status => {
  const { binding } = await setup();
  await prisma.gitHubInstallation.update({ where: { id: binding.id }, data: { status } });
  expect((await POST(request(JSON.stringify(pull)))).status).toBe(403);
});

it("rejects unknown owners and installations, even with a matching repo in another workspace", async () => {
  const { repository } = await setup();
  await setup("two", "202");
  await prisma.repository.update({ where: { id: repository.id }, data: { githubInstallationId: null } });
  for (const payload of [pull, { ...pull, installation: { id: 303 } },
    { ...pull, installation: { id: 202 }, repository: { id: 501, owner: { id: 99 } } }]) {
    expect((await POST(request(JSON.stringify(payload)))).status).toBe(403);
  }
});

it("returns a retryable response without exposing database errors", async () => {
  await setup();
  const req = request(JSON.stringify(pull));
  vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(new Error("internal detail"));
  const response = await POST(req.clone());
  expect(response.status).toBe(503);
  expect(await response.text()).toBe("");
  expect(await prisma.webhookDelivery.count()).toBe(0);
  expect((await POST(req)).status).toBe(204);
  expect(await prisma.webhookDelivery.count()).toBe(1);
});

it("deduplicates concurrent requests and preserves terminal status on later retries", async () => {
  await setup();
  const deliveryId = randomUUID();
  const send = () => POST(request(JSON.stringify(pull), "pull_request", { "x-github-delivery": deliveryId }));
  const responses = await Promise.all([send(), send(), send(), send()]);
  expect(responses.map(r => r.status)).toEqual([204, 204, 204, 204]);
  expect(await prisma.webhookDelivery.count()).toBe(1);
  const before = await prisma.webhookDelivery.update({ where: { deliveryId }, data: { status: "PROCESSED" } });
  expect((await send()).status).toBe(204);
  expect(await prisma.webhookDelivery.findUnique({ where: { deliveryId } })).toEqual(before);
});

it("rejects delivery ID reuse with a changed signed body or workspace", async () => {
  await setup();
  await setup("two", "202");
  const headers = { "x-github-delivery": randomUUID() };
  const send = (body: unknown) => POST(request(JSON.stringify(body), "pull_request", headers));
  expect((await send(pull)).status).toBe(204);
  expect((await send({ ...pull, action: "closed" })).status).toBe(409);
  expect((await send({ ...pull, installation: { id: 202 } })).status).toBe(409);
  expect(await prisma.webhookDelivery.findMany()).toMatchObject([{ action: "opened", installationId: "101" }]);
});

it("rechecks authorization on retries and removes receipts with a deleted repository", async () => {
  const { repository } = await setup();
  const req = request(JSON.stringify(pull));
  expect((await POST(req.clone())).status).toBe(204);
  await prisma.repository.update({ where: { id: repository.id }, data: { githubInstallationId: null } });
  expect((await POST(req)).status).toBe(403);
  await prisma.repository.delete({ where: { id: repository.id } });
  expect(await prisma.webhookDelivery.count()).toBe(0);
});

it("marks older PR snapshots stale in both arrival orders without guessing ties or missing times", async () => {
  await setup();
  const early = "2026-01-01T01:00:00Z";
  const late = "2026-01-01T02:00:00Z";
  for (const updated_at of [early, late, early, late, undefined]) {
    const body = { ...pull, pull_request: { ...pull.pull_request, updated_at } };
    expect((await POST(request(JSON.stringify(body)))).status).toBe(204);
  }
  const rows = await prisma.webhookDelivery.findMany();
  expect(rows).toHaveLength(5);
  for (const row of rows) {
    expect(row.status).toBe(row.githubUpdatedAt?.getTime() === Date.parse(early) ? "STALE" : "PENDING");
  }
});

it("checks stored history for this workflow attempt without suppressing a different attempt", async () => {
  const { repository } = await setup();
  await prisma.workflowRun.create({ data: {
    repositoryId: repository.id, githubRunId: "123", attempt: 1, status: "COMPLETED",
    workflowName: "CI", headSha: "fixture", githubUpdatedAt: new Date("2026-01-02T00:00:00Z"),
  } });
  for (const run_attempt of [1, 2]) {
    const body = { ...run, workflow_run: { ...run.workflow_run, run_attempt, updated_at: "2026-01-01T00:00:00Z" } };
    expect((await POST(request(JSON.stringify(body), "workflow_run"))).status).toBe(204);
  }
  expect(await prisma.webhookDelivery.findMany({ orderBy: { runAttempt: "asc" } }))
    .toMatchObject([{ runAttempt: 1, status: "STALE" }, { runAttempt: 2, status: "PENDING" }]);
});
