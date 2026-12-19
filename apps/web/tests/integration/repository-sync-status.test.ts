import { describe, expect, it, vi } from "vitest";
import { getDashboardStats } from "@/lib/dal/dashboard";
import { getGitHubIntegrationStatus } from "@/lib/dal/github-installations";
import { getRepositories } from "@/lib/dal/repositories";
import { prisma } from "@/lib/prisma";
import { authenticateAs, createWorkspaceFixture, createWorkflowFixture } from "../helpers/fixtures";

vi.mock("@/lib/github/config", () => ({
  getGitHubAppConfig: vi.fn(),
  githubCallbackUri: vi.fn(),
}));

async function setup() {
  const { workspace, user, repository } = await createWorkspaceFixture("sync");
  authenticateAs(user);
  const app = await prisma.gitHubInstallation.create({ data: {
    workspaceId: workspace.id, accountId: "42", accountLogin: "fixture", accountType: "USER",
    status: "ACTIVE", installationId: "100", lastVerifiedAt: new Date(), lastSyncAt: new Date(),
  } });
  await prisma.repository.update({
    where: { id: repository.id }, data: { githubInstallationId: app.id },
  });
  return { workspaceId: workspace.id, repoId: repository.id, appId: app.id };
}

describe("repository history coverage", () => {
  it("does not infer a repository sync from installation activity", async () => {
    const { workspaceId } = await setup();
    expect(await getRepositories(workspaceId)).toMatchObject([{
      githubInstallation: { status: "ACTIVE" },
      pullRequestsSyncedAt: null, workflowRunsSyncedAt: null, lastSyncFailedAt: null,
    }]);
    expect(await getDashboardStats(workspaceId)).toMatchObject({
      openPullRequests: null, workflowRuns: null, ciSuccessRate: null,
    });
  });

  it("reports measured zero independently for each completed import", async () => {
    const { workspaceId, repoId } = await setup();
    const where = { id: repoId };
    await prisma.repository.update({ where, data: { pullRequestsSyncedAt: new Date() } });
    expect(await getDashboardStats(workspaceId)).toMatchObject({
      openPullRequests: 0, workflowRuns: null, prIncomplete: false, ciIncomplete: true,
    });
    await prisma.repository.update({ where, data: { workflowRunsSyncedAt: new Date() } });
    expect(await getDashboardStats(workspaceId)).toMatchObject({ workflowRuns: 0, ciSuccessRate: null });
  });

  it("keeps another repository on the same installation independent", async () => {
    const { workspaceId, repoId, appId } = await setup();
    const date = new Date();
    await prisma.repository.update({
      where: { id: repoId }, data: { pullRequestsSyncedAt: date, workflowRunsSyncedAt: date },
    });
    const other = await prisma.repository.create({ data: {
      workspaceId, githubInstallationId: appId, name: "second", fullName: "fixture/second", githubId: "234",
    } });
    await createWorkflowFixture(repoId, "1", "SUCCESS", 200);
    const rows = await getRepositories(workspaceId);
    expect(rows.find((row) => row.id === other.id)?.workflowRunsSyncedAt).toBeNull();
    expect(rows.find((row) => row.id === repoId)?.workflowRunsSyncedAt).toEqual(date);
    expect(await getDashboardStats(workspaceId)).toMatchObject({
      workflowRuns: 1, ciIncomplete: true, openPullRequests: null, prIncomplete: true,
    });
  });

  it.each(["SUSPENDED", "REVOKED"] as const)("preserves stored history for %s", async (status) => {
    const { workspaceId, repoId, appId } = await setup();
    await createWorkflowFixture(repoId, "retained", "SUCCESS", 200);
    await prisma.gitHubInstallation.update({ where: { id: appId }, data: { status } });
    expect(await getGitHubIntegrationStatus(workspaceId)).toEqual({
      status: status.toLowerCase(), accountLogin: "fixture",
    });
    const [row] = await getRepositories(workspaceId);
    expect(row.githubInstallation).toEqual({ status });
    expect(row._count.workflowRuns).toBe(1);
  });

  it("isolates sync status and coverage across tenants", async () => {
    const { workspaceId } = await setup();
    const other = await createWorkspaceFixture("other");
    await prisma.repository.update({
      where: { id: other.repository.id }, data: { workflowRunsSyncedAt: new Date() },
    });
    expect((await getDashboardStats(workspaceId)).workflowRuns).toBeNull();
    await expect(getGitHubIntegrationStatus(other.workspace.id)).rejects.toThrow("Forbidden");
    await expect(getDashboardStats(other.workspace.id)).rejects.toThrow("Forbidden");
  });
});
