import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import { getCIActivity, getDashboardStats } from "@/lib/dal/dashboard";
import { getWorkflowRunStats, getWorkflowRuns } from "@/lib/dal/workflow-runs";
import { getPullRequests } from "@/lib/dal/pull-requests";
import { prisma } from "@/lib/prisma";
import { authenticateAs, createPullRequestFixture, createWorkspaceFixture } from "../helpers/fixtures";

const now = new Date("2026-12-21T18:00:00Z");
const start = new Date("2026-12-15T00:00:00Z");
const before = new Date(start.getTime() - 1);

afterEach(() => vi.useRealTimers());

async function setup() {
  const a = await createWorkspaceFixture("dashboard");
  const b = await createWorkspaceFixture("other");
  authenticateAs(a.user);
  const run = {
    repositoryId: a.repository.id, githubRunId: "100", workflowName: "Smoke test",
    status: "COMPLETED" as const, conclusion: "SUCCESS" as const, headSha: "abc",
    createdAt: before, startedAt: start, completedAt: null,
  };
  return { a, b, run, workspaceId: a.workspace.id };
}

it("groups completed outcomes by UTC start or creation and keeps unknown durations unknown", async () => {
  const { run, b, workspaceId } = await setup();
  await prisma.workflowRun.createMany({ data: [
    run,
    { ...run, attempt: 2, startedAt: null, createdAt: now, conclusion: "FAILURE" },
    { ...run, githubRunId: "101", startedAt: now, conclusion: "CANCELLED" },
    { ...run, githubRunId: "102", startedAt: before, createdAt: before },
    { ...run, githubRunId: "103", startedAt: new Date(now.getTime() + 1) },
    { ...run, githubRunId: "104", conclusion: null },
    { ...run, githubRunId: "105", status: "IN_PROGRESS", conclusion: null },
    { ...run, repositoryId: b.repository.id, conclusion: "FAILURE" },
  ] });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  const activity = await getCIActivity(workspaceId);
  expect(activity).toHaveLength(7);
  expect(activity[0]).toEqual({ date: "2026-12-15", passed: 1, failed: 0, other: 0 });
  expect(activity[6]).toEqual({ date: "2026-12-21", passed: 0, failed: 1, other: 1 });
  expect(activity.slice(1, 6).every(d => d.passed + d.failed + d.other === 0)).toBe(true);
  expect((await getWorkflowRunStats(workspaceId)).averageDurationMs).toBeNull();
  await expect(getCIActivity(b.workspace.id)).rejects.toThrow("Forbidden");
});

it("keeps exact run links scoped across retries, outcomes and ambiguous names", async () => {
  const { a, b, run, workspaceId } = await setup();
  await prisma.workflowRun.createMany({ data: [
    run, { ...run, attempt: 2, conclusion: "FAILURE" },
    { ...run, githubRunId: "101", workflowName: "Build 100" },
    { ...run, repositoryId: b.repository.id },
  ] });
  const exact = { repositoryId: a.repository.id, githubRunId: "100", attempt: "1" };
  expect(await getWorkflowRuns(workspaceId, exact)).toMatchObject({
    total: 1, items: [{ githubRunId: "100", attempt: 1 }],
  });
  expect((await getWorkflowRuns(workspaceId, { ...exact, conclusion: "FAILURE" })).total).toBe(0);
  expect((await getWorkflowRuns(workspaceId, { ...exact, attempt: undefined, pageSize: 1 })))
    .toMatchObject({ total: 2, totalPages: 2 });
  for (const invalid of [{ attempt: "0" }, { attempt: "2147483648" }, { githubRunId: "100x" },
    { repositoryId: b.repository.id }]) {
    expect((await getWorkflowRuns(workspaceId, { ...exact, ...invalid })).total).toBe(0);
  }
});

it("shares the all-history success denominator with CI History and isolates PR and run filters", async () => {
  const { a, b, run, workspaceId } = await setup();
  await prisma.workflowRun.createMany({ data: [
    run, { ...run, attempt: 2, conclusion: "FAILURE" },
    { ...run, githubRunId: "101", conclusion: "SKIPPED" },
    { ...run, githubRunId: "102", conclusion: null },
    { ...run, githubRunId: "103", status: "QUEUED", conclusion: null },
    { ...run, repositoryId: b.repository.id },
  ] });
  await createPullRequestFixture(a.repository.id, 12);
  await createPullRequestFixture(a.repository.id, 13, "MERGED");
  await createPullRequestFixture(b.repository.id, 12);
  const stats = await getDashboardStats(workspaceId);
  expect(stats).toMatchObject({ openPullRequests: 1, workflowRuns: 5, successful: 1, failed: 1,
    withConclusion: 3, ciSuccessRate: 33.3, lastWebhook: null, ciIncomplete: true });
  expect(stats.ciSuccessRate).toBe((await getWorkflowRunStats(workspaceId)).successRate);
  const prs = await getPullRequests(workspaceId, { search: "#12", repositoryId: a.repository.id });
  expect(prs.items).toMatchObject([{ number: 12, state: "OPEN" }]);
  expect((await getPullRequests(workspaceId, { repositoryId: b.repository.id })).total).toBe(0);
  const runs = await getWorkflowRuns(workspaceId, { search: "100", repositoryId: a.repository.id, conclusion: "FAILURE" });
  expect(runs.items).toMatchObject([{ githubRunId: "100", attempt: 2 }]);
  expect((await getWorkflowRuns(workspaceId, { repositoryId: b.repository.id })).total).toBe(0);
});

it("separates manual sync coverage from processed repository events and excludes foreign receipts", async () => {
  const { a, b, workspaceId } = await setup();
  for (const fixture of [a, b]) {
    const installationId = fixture === a ? "123" : "456";
    const binding = await prisma.gitHubInstallation.create({ data: {
      workspaceId: fixture.workspace.id, installationId, accountId: "42", accountLogin: "dev",
      accountType: "USER", lastVerifiedAt: now, status: "ACTIVE",
    } });
    await prisma.repository.update({ where: { id: fixture.repository.id }, data: {
      githubInstallationId: binding.id, pullRequestsSyncedAt: before,
    } });
    const event = { installationId, repositoryId: fixture.repository.id, resourceId: "1",
      event: "workflow_run", action: "completed", bodyDigest: "a".repeat(64) };
    await prisma.webhookDelivery.createMany({ data: [
      { ...event, deliveryId: randomUUID(), status: "PROCESSED", updatedAt: fixture === a ? start : now },
      { ...event, deliveryId: randomUUID(), status: "FAILED", updatedAt: now },
      { ...event, deliveryId: randomUUID(), repositoryId: null, event: "installation", status: "PROCESSED", updatedAt: now },
    ] });
  }
  expect(await getDashboardStats(workspaceId)).toMatchObject({
    connected: 1, repositories: 1, prImports: 1, ciImports: 0,
    lastWebhook: start, lastPrSync: before, lastCiSync: null, openPullRequests: 0, workflowRuns: null,
  });
});
