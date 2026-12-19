import { generateKeyPairSync } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { syncConnectedRepository } from "@/actions/repositories";
import { initialActionState } from "@/types/action";
import { prisma } from "@/lib/prisma";
import { getGitHubAppConfig } from "@/lib/github/config";
import { syncRepository } from "@/lib/services/repository-sync.service";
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
  respond([pr], pr, new Response("private provider data", { status: 503 }));
  const result = await sync();
  expect(result.message).toContain("CI sync failed");
  expect(result.message).not.toContain("private");
  expect(await stored()).toMatchObject({ workflowRuns: before.workflowRuns,
    workflowRunsSyncedAt: before.workflowRunsSyncedAt, pullRequests: [{ number: 1 }] });
});

it("stops at a rate limit", async () => {
  const { sync } = await setup();
  grant();
  respond(new Response(null, { status: 429 }));
  expect((await sync()).message).toContain("rate limit");
  expect(http).toHaveBeenCalledTimes(4);
});

it("blocks foreign repository IDs and members before any provider request", async () => {
  const { sync, workspaceId } = await setup();
  const other = await createWorkspaceFixture("other");
  await expect(syncRepository(workspaceId, other.repository.id)).rejects.toMatchObject({ code: "FORBIDDEN" });
  await prisma.membership.updateMany({ where: { workspaceId }, data: { role: "MEMBER" } });
  await expect(sync()).rejects.toMatchObject({ code: "FORBIDDEN" });
  expect(http).not.toHaveBeenCalled();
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
});
