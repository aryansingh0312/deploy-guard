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

it("accepts signed repository events without a session or writes", async () => {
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
});

it("verifies exact UTF-8 bytes and permits a signed ping without an installation", async () => {
  const body = JSON.stringify({ zen: "Hello 🌱" }, null, 2);
  const lookup = vi.spyOn(prisma.gitHubInstallation, "findUnique");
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
  const lookup = vi.spyOn(prisma.gitHubInstallation, "findUnique");
  for (const signature of ["", "sha1=abc", "sha256=abc", "sha256=" + "z".repeat(64), sign("other")]) {
    expect((await POST(request("{", "pull_request", { "x-hub-signature-256": signature }))).status).toBe(401);
  }
  expect(lookup).not.toHaveBeenCalled();
});

it("rejects malformed JSON, event confusion, invalid delivery IDs and inconsistent payloads before lookup", async () => {
  const lookup = vi.spyOn(prisma.gitHubInstallation, "findUnique");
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
  vi.spyOn(prisma.gitHubInstallation, "findUnique").mockRejectedValueOnce(new Error("internal detail"));
  const response = await POST(request(JSON.stringify(pull)));
  expect(response.status).toBe(503);
  expect(await response.text()).toBe("");
});
