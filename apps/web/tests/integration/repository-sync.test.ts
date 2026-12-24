import { generateKeyPairSync, randomUUID } from "node:crypto";
import { checkDependencyPaths } from "@/actions/dependencies";
import { afterEach, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { syncConnectedRepository } from "@/actions/repositories";
import { initialActionState } from "@/types/action";
import { prisma } from "@/lib/prisma";
import { getGitHubAppConfig } from "@/lib/github/config";
import { getRepositories } from "@/lib/dal/repositories";
import { syncRepository } from "@/lib/services/repository-sync.service";
import { collectPullChanges } from "@/lib/services/pull-changes.service";
import { ForbiddenError } from "@/lib/errors";
import { authenticateAs, createWorkspaceFixture } from "../helpers/fixtures";

vi.mock("@/lib/github/config", () => ({ getGitHubAppConfig: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const http = vi.fn<typeof fetch>();
const repo = { id: 501, owner: { id: 42 }, name: "demo", full_name: "dev/demo",
  private: true, default_branch: "trunk", description: null };
const created_at = "2025-01-01T00:00:00Z";
const later = "2025-01-01T00:05:00Z";
const pr = { id: 10, number: 1, title: "Example", state: "closed", merged: true, user: null,
  head: { ref: "feature", sha: "123" }, base: { ref: "trunk", sha: "456" },
  created_at, updated_at: created_at, additions: 2, deletions: 1, changed_files: 1 };
const run = { id: 11, run_attempt: 2, status: "completed", conclusion: "failure",
  name: "CI", head_sha: "123", head_branch: null, created_at, updated_at: created_at };

async function setup() {
  vi.stubGlobal("fetch", http.mockReset());
  vi.mocked(getGitHubAppConfig).mockReturnValue({
    privateKey, appId: "123", clientId: "fixture", slug: "fixture", clientSecret: "unused",
  });
  const { user, workspace, repository } = await createWorkspaceFixture("sync");
  authenticateAs(user);
  const workspaceId = workspace.id;
  await prisma.workspace.update({ where: { id: workspaceId }, data: { personalOwnerId: user.id } });
  const binding = await prisma.gitHubInstallation.create({ data: {
    workspaceId, installationId: "101", accountId: "42", accountLogin: "dev",
    accountType: "USER", lastVerifiedAt: new Date(), status: "ACTIVE",
  } });
  const where = { id: repository.id };
  await prisma.repository.update({ where, data: { githubId: "501", githubInstallationId: binding.id } });
  return { workspaceId, where, sync: () => syncRepository(workspaceId, repository.id),
    stored: () => prisma.repository.findUniqueOrThrow({ where, include: { pullRequests: true, workflowRuns: true } }) };
}

function respond(...responses: unknown[]) {
  for (const value of responses) http.mockResolvedValueOnce(value instanceof Response ? value : Response.json(value));
}
function grant(metadata = repo) {
  respond({ id: 101, app_id: 123, target_type: "User", suspended_at: null,
    account: { id: 42, login: "dev", type: "User" } },
  { token: "temporary", expires_at: new Date(Date.now() + 3600000).toISOString() },
  { total_count: 1, repositories: [metadata] });
}
afterEach(() => vi.unstubAllGlobals());

it("returns only dependency paths at the assessment revision and rejects foreign snapshots", async () => {
  const { sync, where } = await setup();
  const detail = { ...pr, base: { ...pr.base, sha: "b".repeat(40) },
    head: { ...pr.head, sha: "a".repeat(40) }, changed_files: 3 };
  grant();
  respond([detail], detail, { workflow_runs: [] });
  await sync();
  const foreign = await createWorkspaceFixture("outside");
  const snapshot = (repositoryId: string) => prisma.featureSnapshot.create({ data: {
    repositoryId, githubRunId: "1", workflowId: "2", headSha: detail.head.sha, attempt: 1,
    requestDelivery: randomUUID(), cutoff: new Date(), schemaVersion: 1, coverage: "partial",
    trigger: "pull_request", pullNumber: 1, pullBaseSha: detail.base.sha, pullHeadSha: detail.head.sha,
    assessment: { create: { stage: "PRE_RUN", severity: "unknown", ruleVersion: 1, findings: [] } },
  } });
  const local = await snapshot(where.id);
  const other = await snapshot(foreign.repository.id);
  http.mockClear();
  expect(await checkDependencyPaths(other.id)).toEqual({ status: "unavailable" });
  expect(await checkDependencyPaths("invalid")).toEqual({ status: "unavailable" });
  expect(http).not.toHaveBeenCalled();
  const files = [
    { filename: "docs/moved", previous_filename: "web/package.json", status: "renamed", additions: 1, deletions: 1 },
    { filename: "pnpm-lock.yaml", status: "modified", additions: 1, deletions: 0, patch: "private" },
    { filename: "private.ts", status: "modified", additions: 0, deletions: 0 },
  ];
  grant();
  respond(detail, files, detail);
  expect(await checkDependencyPaths(local.id)).toEqual({ status: "complete", truncated: false, paths: [
    { path: "web/package.json", kind: "Manifest", change: "renamed from" },
    { path: "pnpm-lock.yaml", kind: "Lockfile", change: "modified" },
  ] });
  grant();
  respond(detail, [files[2]], detail);
  expect(await checkDependencyPaths(local.id)).toEqual({ status: "partial", paths: [], truncated: false });
  const moved = { ...detail, base: { sha: "c".repeat(40) } };
  grant();
  respond(moved, files, moved);
  expect(await checkDependencyPaths(local.id)).toEqual({ status: "unavailable" });
});

it("collects only connected PR metadata and denies other workspaces before GitHub access", async () => {
  const { workspaceId, sync, stored } = await setup();
  const detail = { ...pr, base: { ...pr.base, sha: "b".repeat(40) },
    head: { ...pr.head, sha: "a".repeat(40) } };
  grant();
  respond([detail], detail, { workflow_runs: [] });
  await sync();
  const [pull] = (await stored()).pullRequests;
  grant();
  respond(detail, [{ filename: "test.ts", status: "added", additions: 2, deletions: 1 }], detail);
  expect(await collectPullChanges(workspaceId, pull.id)).toMatchObject({
    status: "complete", headSha: detail.head.sha, files: [{ path: "test.ts" }],
  });
  const other = await createWorkspaceFixture("other-changes");
  authenticateAs(other.user);
  http.mockClear();
  await expect(collectPullChanges(other.workspace.id, pull.id)).rejects.toThrow(ForbiddenError);
  await expect(collectPullChanges(workspaceId, pull.id)).rejects.toThrow();
  expect(http).not.toHaveBeenCalled();
});

it("syncs scoped history through the action and updates existing rows on replay", async () => {
  const { where, sync, stored } = await setup();
  grant();
  respond([pr], pr, { workflow_runs: [run] });
  const form = new FormData();
  form.set("repositoryId", where.id);
  form.set("workspaceId", "foreign");
  expect(await syncConnectedRepository(initialActionState, form)).toMatchObject({ status: "success" });
  expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  expect(JSON.parse(String(http.mock.calls[1][1]?.body))).toMatchObject({ repository_ids: [501] });
  expect(http.mock.calls[3][0]).toContain("/repos/dev/demo/pulls?state=all");
  grant();
  respond([pr], { ...pr, title: "Changed", updated_at: later },
    { workflow_runs: [{ ...run, conclusion: "success", updated_at: later }] });
  expect(await sync()).toMatchObject({ status: "success" });
  expect(await stored()).toMatchObject({
    fullName: "dev/demo", pullRequestsSyncedAt: expect.any(Date), workflowRunsSyncedAt: expect.any(Date),
    lastSyncFailedAt: null,
    pullRequests: [{ title: "Changed", state: "MERGED", additions: 2, openedAt: new Date(created_at) }],
    workflowRuns: [{ attempt: 2, conclusion: "SUCCESS", createdAt: new Date(created_at), completedAt: null }],
  });
});

it.each([created_at, later, null, undefined])("ignores conflicting stale, tied or undated data (%s)", async updated_at => {
  const { sync, stored } = await setup();
  grant();
  respond([pr], { ...pr, updated_at: later }, { workflow_runs: [{ ...run, updated_at: later }] });
  await sync();
  const before = await stored();
  expect(before.pullRequests[0].githubUpdatedAt).toEqual(new Date(later));
  expect(before.workflowRuns[0].githubUpdatedAt).toEqual(new Date(later));
  grant();
  respond([pr], { ...pr, title: "Stale", updated_at }, { workflow_runs: [{ ...run, conclusion: "success", updated_at }] });
  expect(await sync()).toMatchObject({ status: "success" });
  const after = await stored();
  expect(after.pullRequests).toEqual(before.pullRequests);
  expect(after.workflowRuns).toEqual(before.workflowRuns);
});

it("accepts same-second progress but protects completed attempts and merged PRs", async () => {
  const { sync, stored } = await setup();
  const open = { ...pr, merged: false, state: "open" };
  const queued = { ...run, status: "queued", conclusion: null };
  grant();
  respond([open], open, { workflow_runs: [queued] });
  await sync();
  grant();
  respond([open], open, { workflow_runs: [{ ...queued, status: "in_progress", run_started_at: created_at }] });
  await sync();
  expect((await stored()).workflowRuns[0].status).toBe("IN_PROGRESS");
  grant();
  respond([pr], pr, { workflow_runs: [run] });
  await sync();
  grant();
  respond([open], { ...open, updated_at: later }, { workflow_runs: [{ ...queued, updated_at: later }] });
  await sync();
  expect(await stored()).toMatchObject({ pullRequests: [{ state: "MERGED" }],
    workflowRuns: [{ status: "COMPLETED", conclusion: "FAILURE", startedAt: new Date(created_at), completedAt: null }] });
});

it("keeps unknown values and upgrades undated rows when a dated snapshot arrives", async () => {
  const { sync, stored } = await setup();
  grant();
  respond([pr], { ...pr, updated_at: null }, { workflow_runs: [
    { ...run, status: "future_state", conclusion: "future_result", updated_at: undefined },
  ] });
  await sync();
  expect(await stored()).toMatchObject({ pullRequests: [{ githubUpdatedAt: null }],
    workflowRuns: [{ status: "UNKNOWN", rawStatus: "future_state", conclusion: "OTHER",
      rawConclusion: "future_result", githubUpdatedAt: null }] });
  grant();
  respond([pr], pr, { workflow_runs: [run] });
  await sync();
  expect(await stored()).toMatchObject({ pullRequests: [{ githubUpdatedAt: new Date(created_at) }],
    workflowRuns: [{ status: "COMPLETED", githubUpdatedAt: new Date(created_at) }] });
});

it("rolls back when a PR number points to a different external identity", async () => {
  const { sync, stored } = await setup();
  grant();
  respond([pr], pr, { workflow_runs: [] });
  await sync();
  const before = await stored();
  grant();
  const replacement = { ...pr, id: 999, updated_at: later };
  respond([replacement], replacement, { workflow_runs: [run] });
  await expect(sync()).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await stored()).toEqual(before);
});

it("keeps attempt versions independent when a delayed completion arrives", async () => {
  const { sync, stored } = await setup();
  const first = { ...run, run_attempt: 1, status: "in_progress", conclusion: null };
  grant();
  respond([], { workflow_runs: [first, { ...run, updated_at: later }] });
  await sync();
  grant();
  respond([], { workflow_runs: [
    { ...run, run_attempt: 1, conclusion: "success", updated_at: "2025-01-01T00:02:00Z" },
    { ...run, conclusion: "cancelled" },
  ] });
  await sync();
  expect((await stored()).workflowRuns.sort((a, b) => a.attempt - b.attempt)).toMatchObject([
    { attempt: 1, conclusion: "SUCCESS" }, { attempt: 2, conclusion: "FAILURE" },
  ]);
});

it("rejects invalid provider timestamps without claiming CI coverage", async () => {
  const { sync, stored } = await setup();
  grant();
  respond([], { workflow_runs: [{ ...run, updated_at: "invalid" }] });
  expect(await sync()).toMatchObject({ status: "error" });
  expect(await stored()).toMatchObject({ workflowRuns: [], workflowRunsSyncedAt: null });
});

it("paginates both histories and keeps distinct workflow attempts", async () => {
  const { sync, stored } = await setup();
  grant();
  const prs = Array.from({ length: 10 }, (_, i) => ({ ...pr, id: i + 1, number: i + 1 }));
  const runs = Array.from({ length: 50 }, (_, i) => ({ ...run, id: i + 1 }));
  respond(prs, ...prs, [], { workflow_runs: runs }, { workflow_runs: [{ ...run, run_attempt: 1 }] });
  expect(await sync()).toMatchObject({ status: "success" });
  expect((await stored()).workflowRuns).toHaveLength(51);
  expect(http.mock.calls.filter(([url]) => String(url).endsWith("page=2"))).toHaveLength(2);
});

it("rejects missing PR counts, records empty CI coverage and recovers on retry", async () => {
  const { sync, stored } = await setup();
  grant();
  respond([pr], { ...pr, additions: undefined }, { workflow_runs: [] });
  expect(await sync()).toMatchObject({ status: "error" });
  expect(await stored()).toMatchObject({ pullRequests: [], pullRequestsSyncedAt: null,
    workflowRunsSyncedAt: expect.any(Date), lastSyncFailedAt: expect.any(Date) });
  grant();
  respond([], { workflow_runs: [] });
  await sync();
  expect(await stored()).toMatchObject({ pullRequestsSyncedAt: expect.any(Date), lastSyncFailedAt: null });
});

it("preserves CI history and its timestamp when GitHub fails", async () => {
  const { sync, stored } = await setup();
  grant();
  respond([], { workflow_runs: [run] });
  await sync();
  const before = await stored();
  grant();
  respond([pr], pr, ...Array.from({ length: 3 }, () => new Response("private provider data", { status: 503 })));
  const result = await sync();
  expect(result.message).toContain("CI sync failed");
  expect(result.message).not.toContain("private");
  expect(await prisma.repositorySyncJob.findFirst({ where: { status: "PARTIAL" } }))
    .toMatchObject({ retries: 2, pullsRead: 1, runsRead: null });
  expect(await stored()).toMatchObject({ workflowRuns: before.workflowRuns,
    workflowRunsSyncedAt: before.workflowRunsSyncedAt, pullRequests: [{ number: 1 }] });
});

it("stops at a rate limit", async () => {
  const { sync } = await setup();
  grant();
  respond(new Response(null, { status: 429 }));
  expect((await sync()).message).toContain("rate limit");
  await expect(sync()).rejects.toThrow("Retry after");
  expect(await prisma.repositorySyncJob.findMany()).toMatchObject([
    { status: "FAILED", retryAt: expect.any(Date), retries: 0 },
  ]);
  expect(http).toHaveBeenCalledTimes(4);
});

it("recovers transient reads with one shared retry budget and exposes a scoped receipt", async () => {
  const { sync, workspaceId } = await setup();
  grant();
  respond(new Response(null, { status: 502 }), [], new Response(null, { status: 504 }), { workflow_runs: [run] });
  expect(await sync()).toMatchObject({ status: "success" });
  const [repository] = await getRepositories(workspaceId);
  expect(repository.latestSync).toMatchObject({
    status: "SUCCEEDED", retries: 2, pullsRead: 0, runsRead: 1, retryAt: null,
    startedAt: expect.any(Date), finishedAt: expect.any(Date),
  });
  expect(repository.latestSync).not.toHaveProperty("repositoryId");
  expect(http).toHaveBeenCalledTimes(7);
});

it("does not retry forbidden reads", async () => {
  const { sync } = await setup();
  grant();
  respond(new Response(null, { status: 403 }), { workflow_runs: [] });
  await sync();
  expect(http).toHaveBeenCalledTimes(5);
  expect(await prisma.repositorySyncJob.findFirst()).toMatchObject({
    status: "PARTIAL", retries: 0, pullsRead: null, runsRead: 0,
  });
});

it("honors Retry-After and allows a new sync once the cooldown expires", async () => {
  const { sync } = await setup();
  grant();
  const before = Date.now();
  respond([], new Response(null, { status: 403, headers: { "retry-after": "120" } }));
  await sync();
  const job = await prisma.repositorySyncJob.findFirstOrThrow();
  expect(job.retryAt?.getTime()).toBeGreaterThanOrEqual(before + 120_000);
  expect(job.status).toBe("PARTIAL");
  await expect(sync()).rejects.toMatchObject({ code: "CONFLICT" });
  await prisma.repositorySyncJob.update({ where: { id: job.id }, data: { retryAt: new Date(0) } });
  grant();
  respond([], { workflow_runs: [] });
  expect(await sync()).toMatchObject({ status: "success" });
  expect(await prisma.repositorySyncJob.count()).toBe(2);
});

it("rolls back history when an expired job tries to commit", async () => {
  const { sync, stored } = await setup();
  grant();
  respond([pr], pr);
  http.mockImplementationOnce(async () => {
    await prisma.repositorySyncJob.updateMany({ data: { expiresAt: new Date(0) } });
    return Response.json({ workflow_runs: [run] });
  });
  await expect(sync()).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await stored()).toMatchObject({ pullRequests: [], workflowRuns: [], pullRequestsSyncedAt: null });
});

it("blocks a concurrent request while GitHub is responding", async () => {
  const { sync } = await setup();
  grant();
  let conflict: unknown;
  http.mockImplementationOnce(async () => {
    conflict = await sync().catch(error => error);
    return Response.json([]);
  });
  respond({ workflow_runs: [] });
  expect(await sync()).toMatchObject({ status: "success" });
  expect(conflict).toMatchObject({ code: "CONFLICT" });
  expect(await prisma.repositorySyncJob.count()).toBe(1);
  expect(http).toHaveBeenCalledTimes(5);
});

it.each(["PENDING", "RUNNING"] as const)("recovers an expired %s job", async status => {
  const { sync, where, workspaceId } = await setup();
  const expired = await prisma.repositorySyncJob.create({ data: {
    repositoryId: where.id, status, createdAt: new Date(0), expiresAt: new Date(1),
  } });
  expect((await getRepositories(workspaceId))[0].latestSync?.status).toBe("INTERRUPTED");
  grant();
  respond([], { workflow_runs: [] });
  await sync();
  expect(await prisma.repositorySyncJob.findUnique({ where: { id: expired.id } }))
    .toMatchObject({ status: "INTERRUPTED", finishedAt: expect.any(Date) });
  expect((await getRepositories(workspaceId))[0].latestSync?.status).toBe("SUCCEEDED");
});

it("blocks foreign repository IDs and members before any provider request", async () => {
  const { sync, workspaceId } = await setup();
  const other = await createWorkspaceFixture("other");
  await expect(syncRepository(workspaceId, other.repository.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await prisma.membership.updateMany({ where: { workspaceId }, data: { role: "MEMBER" } });
  await expect(sync()).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(http).not.toHaveBeenCalled();
  expect(await prisma.repositorySyncJob.count()).toBe(0);
});

it("rejects an unexpected repository before fetching any history", async () => {
  const { sync, stored } = await setup();
  grant({ ...repo, id: 502 });
  expect(await sync()).toMatchObject({ status: "error" });
  expect(http).toHaveBeenCalledTimes(3);
  expect((await stored()).pullRequestsSyncedAt).toBeNull();
});

it("discards results if the repository changes during fetch", async () => {
  const { sync, where, stored } = await setup();
  grant();
  respond([pr], pr);
  http.mockImplementationOnce(async () => {
    await prisma.repository.update({ where, data: { name: "changed" } });
    return Response.json({ workflow_runs: [] });
  });
  await expect(sync()).rejects.toMatchObject({ code: "CONFLICT" });
  expect(await stored()).toMatchObject({ name: "changed", pullRequests: [], workflowRunsSyncedAt: null });
  expect(await prisma.repositorySyncJob.findFirst()).toMatchObject({ status: "FAILED", finishedAt: expect.any(Date) });
});
