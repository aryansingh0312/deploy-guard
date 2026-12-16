import { describe, expect, it } from "vitest";
import { getActiveInstallation } from "@/lib/dal/github-installations";
import { prisma } from "@/lib/prisma";
import {
  authenticateAs,
  createWorkspaceFixture,
  createWorkflowFixture,
} from "../helpers/fixtures";

function install(workspaceId: string, installationId = "101") {
  return prisma.gitHubInstallation.create({
    data: {
      workspaceId,
      installationId,
      accountId: "42",
      accountLogin: "developer",
      accountType: "USER",
      status: "ACTIVE",
      lastVerifiedAt: new Date(),
    },
  });
}

describe("GitHub installation bindings", () => {
  it("leaves repositories unbound until explicitly linked", async () => {
    const { workspace, repository, user } = await createWorkspaceFixture("a");
    authenticateAs(user);
    const app = await install(workspace.id);
    expect(repository.githubInstallationId).toBeNull();
    expect(app.lastSyncAt).toBeNull();
    expect(app.lastSyncErrorCode).toBeNull();
    expect(await getActiveInstallation(workspace.id, app.id)).toEqual({
      installationId: "101", accountId: "42", accountLogin: "developer",
    });
  });

  it("allows only one workspace to win concurrent installation claims", async () => {
    const a = await createWorkspaceFixture("a");
    const b = await createWorkspaceFixture("b");
    const claims = await Promise.allSettled([install(a.workspace.id), install(b.workspace.id)]);
    expect(claims.filter((claim) => claim.status === "fulfilled")).toHaveLength(1);
    expect(claims).toContainEqual(expect.objectContaining({
      status: "rejected", reason: expect.objectContaining({ code: "P2002" }),
    }));
  });

  it("rejects noncanonical external IDs", async () => {
    const { workspace } = await createWorkspaceFixture("a");
    await expect(install(workspace.id, "0101")).rejects.toThrow(/external_ids_check/);
  });

  it("blocks reassignment even without attached repositories", async () => {
    const a = await createWorkspaceFixture("a");
    const b = await createWorkspaceFixture("b");
    const app = await install(a.workspace.id);
    await expect(prisma.gitHubInstallation.update({
      where: { id: app.id }, data: { workspaceId: b.workspace.id },
    })).rejects.toThrow(/immutable/);
  });

  it("rejects cross-workspace repository links at the database boundary", async () => {
    const a = await createWorkspaceFixture("a");
    const b = await createWorkspaceFixture("b");
    const app = await install(a.workspace.id);
    await expect(prisma.repository.update({
      where: { id: b.repository.id }, data: { githubInstallationId: app.id },
    })).rejects.toMatchObject({ code: "P2003" });
  });

  it("scopes lookup to the authorized workspace and rejects outsiders", async () => {
    const a = await createWorkspaceFixture("a");
    const b = await createWorkspaceFixture("b");
    const app = await install(b.workspace.id);
    authenticateAs(a.user);
    expect(await getActiveInstallation(a.workspace.id, app.id)).toBeNull();
    await expect(getActiveInstallation(b.workspace.id, app.id)).rejects.toThrow("Forbidden");
  });

  it("denies members without repository connection permission", async () => {
    const { workspace, user } = await createWorkspaceFixture("a");
    const app = await install(workspace.id);
    await prisma.membership.update({
      where: { userId_workspaceId: { userId: user.id, workspaceId: workspace.id } },
      data: { role: "MEMBER" },
    });
    authenticateAs(user);
    await expect(getActiveInstallation(workspace.id, app.id)).rejects.toThrow("Forbidden");
  });

  it.each(["SUSPENDED", "REVOKED"] as const)("preserves history when %s", async (status) => {
    const { workspace, repository, user } = await createWorkspaceFixture("a");
    authenticateAs(user);
    const app = await install(workspace.id);
    const run = await createWorkflowFixture(repository.id, "a", "SUCCESS", 500);
    await prisma.repository.update({
      where: { id: repository.id }, data: { githubInstallationId: app.id },
    });
    await prisma.gitHubInstallation.update({ where: { id: app.id }, data: { status } });
    expect(await getActiveInstallation(workspace.id, app.id)).toBeNull();
    await expect(prisma.gitHubInstallation.delete({ where: { id: app.id } }))
      .rejects.toMatchObject({ code: "P2003" });
    expect(await prisma.workflowRun.findUnique({ where: { id: run.id } })).toEqual(run);
  });
});
