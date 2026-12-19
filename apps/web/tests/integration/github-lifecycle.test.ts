import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { checkGitHubAccess } from "@/actions/github";
import { getGitHubIntegrationStatus } from "@/lib/dal/github-installations";
import { getGitHubAppConfig } from "@/lib/github/config";
import { createInstallationToken } from "@/lib/github/client";
import { prisma } from "@/lib/prisma";
import { refreshInstallationAccess } from "@/lib/services/github-installation.service";
import { authenticateAs, createWorkspaceFixture, createWorkflowFixture } from "../helpers/fixtures";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/github/config", () => ({
  getGitHubAppConfig: vi.fn(),
  githubCallbackUri: () => "http://localhost:3000/api/github/authorize/callback",
}));

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const http = vi.fn<typeof fetch>();
const app = { id: 123, slug: "fixture" };
const active = {
  id: 101, app_id: app.id, target_type: "User", suspended_at: null,
  account: { id: 42, login: "dev", type: "User" },
};
const suspended = { ...active, suspended_at: "2026-01-01T00:00:00Z" };

beforeEach(() => {
  vi.stubGlobal("fetch", http.mockReset());
  vi.mocked(getGitHubAppConfig).mockReturnValue({
    privateKey, appId: String(app.id), clientId: "fixture", slug: app.slug, clientSecret: "unused",
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

async function setup() {
  const { workspace, user, repository } = await createWorkspaceFixture("lifecycle");
  authenticateAs(user);
  const workspaceId = workspace.id;
  await prisma.workspace.update({ where: { id: workspaceId }, data: { personalOwnerId: user.id } });
  const binding = await prisma.gitHubInstallation.create({ data: {
    workspaceId, accountId: "42", accountType: "USER", accountLogin: "dev",
    installationId: "101", status: "ACTIVE", lastVerifiedAt: new Date(0),
  } });
  await prisma.repository.update({ where: { id: repository.id }, data: { githubInstallationId: binding.id } });
  const read = () => prisma.gitHubInstallation.findUniqueOrThrow({ where: { id: binding.id } });
  return { workspaceId, binding, user, repository, read };
}

describe("GitHub installation lifecycle", () => {
  it("checks the session workspace, updates verification time and invalidates dashboard views", async () => {
    const { read } = await setup();
    http.mockResolvedValueOnce(Response.json(active));
    expect(await checkGitHubAccess()).toMatchObject({ status: "success" });
    expect(http.mock.calls[0][0]).toBe("https://api.github.com/app/installations/101");
    expect(http.mock.calls[0][1]).toMatchObject({ method: "GET", cache: "no-store", redirect: "error" });
    expect((await read()).lastVerifiedAt.getTime()).toBeGreaterThan(0);
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
  });

  it("detects suspension, blocks token issuance and permits verified recovery", async () => {
    const { workspaceId, binding } = await setup();
    http.mockResolvedValueOnce(Response.json(suspended));
    expect(await refreshInstallationAccess(workspaceId)).toBe("SUSPENDED");
    expect((await getGitHubIntegrationStatus(workspaceId)).status).toBe("suspended");
    await expect(createInstallationToken(workspaceId, binding.id)).rejects.toThrow("unavailable");
    expect(http).toHaveBeenCalledTimes(1);
    http.mockResolvedValueOnce(Response.json(active));
    expect(await refreshInstallationAccess(workspaceId)).toBe("ACTIVE");
    expect((await getGitHubIntegrationStatus(workspaceId)).status).toBe("connected");
  });

  it("confirms removal, retains history and refuses to reactivate the old binding", async () => {
    const { workspaceId, binding, repository, read } = await setup();
    const run = await createWorkflowFixture(repository.id, "keep", "SUCCESS", 500);
    const delivery = await prisma.webhookDelivery.create({ data: {
      deliveryId: crypto.randomUUID(), repositoryId: repository.id, installationId: binding.installationId,
      event: "workflow_run", action: "completed", resourceId: "123", runAttempt: 1, bodyDigest: "a".repeat(64),
    } });
    http.mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json(app))
      .mockResolvedValueOnce(Response.json([]));
    expect(await refreshInstallationAccess(workspaceId)).toBe("REVOKED");
    expect((await read()).status).toBe("REVOKED");
    expect(await prisma.webhookDelivery.findUnique({ where: { deliveryId: delivery.deliveryId } }))
      .toMatchObject({ status: "CANCELLED" });
    expect(await prisma.workflowRun.findUnique({ where: { id: run.id } })).toEqual(run);
    await expect(createInstallationToken(workspaceId, binding.id)).rejects.toThrow("unavailable");
    await expect(refreshInstallationAccess(workspaceId)).rejects.toThrow("No installation");
    expect(http).toHaveBeenCalledTimes(3);
  });

  it.each([401, 403, 429, 500, 503])("retains the last good result on HTTP %i", async (status) => {
    const { read, binding } = await setup();
    http.mockResolvedValueOnce(new Response("private detail", { status }));
    const result = await checkGitHubAccess();
    expect(result.status).toBe("error");
    expect(result.message).not.toContain("private detail");
    expect(await read()).toEqual(binding);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("rejects a 404 from a different app", async () => {
    const { read, binding } = await setup();
    http.mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json({ ...app, id: 456 }));
    expect((await checkGitHubAccess()).status).toBe("error");
    expect(await read()).toEqual(binding);
  });

  it("does not revoke when the next installation page contradicts a 404", async () => {
    const { read, binding } = await setup();
    http.mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(Response.json(app))
      .mockResolvedValueOnce(Response.json(Array.from({ length: 100 }, (_, i) => ({ id: i + 1, app_id: app.id }))))
      .mockResolvedValueOnce(Response.json([active]));
    expect((await checkGitHubAccess()).status).toBe("error");
    expect(http.mock.calls[3][0]).toContain("page=2");
    expect(await read()).toEqual(binding);
  });

  it.each([suspended, {}, { ...active, account: { ...active.account, id: 55 } },
    { ...active, app_id: 500 }, { ...active, id: 999 }])(
    "never requests a token for an inactive or unverified identity", async (response) => {
      const { workspaceId, binding } = await setup();
      http.mockResolvedValueOnce(Response.json(response));
      await expect(createInstallationToken(workspaceId, binding.id)).rejects.toThrow();
      expect(http).toHaveBeenCalledTimes(1);
    },
  );

  it("keeps the status unchanged when the network fails", async () => {
    const { read, binding } = await setup();
    http.mockRejectedValueOnce(new Error("private detail"));
    expect((await checkGitHubAccess()).status).toBe("error");
    expect(await read()).toEqual(binding);
  });

  it("rejects foreign workspaces and members before contacting GitHub", async () => {
    const { workspaceId } = await setup();
    const other = await createWorkspaceFixture("foreign");
    await expect(refreshInstallationAccess(other.workspace.id)).rejects.toThrow("Forbidden");
    await prisma.membership.updateMany({ where: { workspaceId }, data: { role: "MEMBER" } });
    await expect(refreshInstallationAccess(workspaceId)).rejects.toThrow("Forbidden");
    expect(http).not.toHaveBeenCalled();
  });

  it("does not overwrite a concurrent revocation with a delayed active response", async () => {
    const { workspaceId, read, binding } = await setup();
    http.mockImplementationOnce(async () => {
      await prisma.gitHubInstallation.update({ where: { id: binding.id }, data: { status: "REVOKED" } });
      return Response.json(active);
    });
    await expect(refreshInstallationAccess(workspaceId)).rejects.toThrow("changed");
    expect((await read()).status).toBe("REVOKED");
  });

  it("rechecks authority before persisting a result", async () => {
    const { workspaceId, read, binding } = await setup();
    http.mockImplementationOnce(async () => {
      await prisma.membership.updateMany({ where: { workspaceId }, data: { role: "MEMBER" } });
      return Response.json(suspended);
    });
    await expect(refreshInstallationAccess(workspaceId)).rejects.toThrow("changed");
    expect(await read()).toEqual(binding);
  });

  it("stops before minting a token if the binding changes during verification", async () => {
    const { workspaceId, binding } = await setup();
    http.mockImplementationOnce(async () => {
      await prisma.gitHubInstallation.update({ where: { id: binding.id }, data: { status: "SUSPENDED" } });
      return Response.json(active);
    });
    await expect(createInstallationToken(workspaceId, binding.id)).rejects.toThrow("unavailable");
    expect(http).toHaveBeenCalledTimes(1);
  });
});
