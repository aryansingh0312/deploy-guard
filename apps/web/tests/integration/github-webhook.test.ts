import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/webhooks/github/route";
import { maxWebhookBytes } from "@/lib/github/webhook";
import { prisma } from "@/lib/prisma";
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
