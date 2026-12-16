import { createHash, randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import { startGitHubInstallation } from "@/actions/github";
import { prisma } from "@/lib/prisma";
import {
  beginGitHubAuthorization,
  createInstallationUrl,
} from "@/lib/services/github-installation.service";
import { authenticateAs, createWorkspaceFixture } from "../helpers/fixtures";

const { getAll } = vi.hoisted(() => ({ getAll: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll }) }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/github/config", () => ({
  getGitHubAppConfig: () => ({ slug: "fixture-app", clientId: "fixture" }),
  githubCallbackUri: () => "http://localhost:3000/api/github/authorize/callback",
}));

function consumeInstallationState(workspaceId: string, state: unknown) {
  return beginGitHubAuthorization(workspaceId, state, "101");
}

const states = prisma.gitHubInstallationState;
const cookie = (value: string) => ({ name: "authjs.session-token", value });

async function setup() {
  const { user, workspace } = await createWorkspaceFixture("a");
  authenticateAs(user);
  const session = await prisma.session.create({
    data: { userId: user.id, sessionToken: randomUUID(), expires: new Date(Date.now() + 3600000) },
  });
  getAll.mockReturnValue([cookie(session.sessionToken)]);
  return { user, workspaceId: workspace.id, session };
}

async function start(workspaceId: string) {
  return new URL(await createInstallationUrl(workspaceId)).searchParams.get("state");
}

describe("GitHub installation initiation", () => {
  it("redirects to the configured app and stores only the expiring digest", async () => {
    const { user, workspaceId, session } = await setup();
    await prisma.workspace.update({ where: { id: workspaceId }, data: { personalOwnerId: user.id } });
    getAll.mockReturnValue([{ name: "__Secure-authjs.session-token", value: session.sessionToken }]);
    const now = Date.now();
    await startGitHubInstallation();
    const url = vi.mocked(redirect).mock.calls[0][0];
    expect(url).toMatch(/^https:\/\/github\.com\/apps\/fixture-app\/installations\/new\?state=[\w-]{43}$/);
    const state = new URL(url).searchParams.get("state") ?? "";
    const row = await states.findUniqueOrThrow({ where: { sessionId: session.id } });
    expect(row.stateHash).toBe(createHash("sha256").update(state).digest("hex"));
    expect(row.expiresAt.getTime()).toBeGreaterThanOrEqual(now + 600000);
    expect(row.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 600000);
  });

  it("allows exactly one concurrent callback", async () => {
    const { workspaceId } = await setup();
    const state = await start(workspaceId);
    const consume = () => consumeInstallationState(workspaceId, state);
    const results = await Promise.allSettled([consume(), consume()]);
    expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    await expect(consume()).rejects.toThrow("Invalid or expired");
    expect(await states.count({ where: { pendingInstallationId: "101" } })).toBe(1);
  });

  it("invalidates earlier starts and rejects tampering without burning valid state", async () => {
    const { workspaceId } = await setup();
    const old = await start(workspaceId);
    const current = await start(workspaceId);
    expect(await states.count()).toBe(1);
    for (const input of [old, null, "short", "a".repeat(43)]) {
      await expect(consumeInstallationState(workspaceId, input)).rejects.toThrow("Invalid or expired");
    }
    await consumeInstallationState(workspaceId, current);
  });

  it("limits state lifetime to the session and rejects expired state", async () => {
    const { workspaceId, session } = await setup();
    const expires = new Date(Date.now() + 30000);
    await prisma.session.update({ where: { id: session.id }, data: { expires } });
    const state = await start(workspaceId);
    const where = { sessionId: session.id };
    expect((await states.findUniqueOrThrow({ where })).expiresAt).toEqual(expires);
    await states.update({ where, data: { expiresAt: new Date(0) } });
    await expect(consumeInstallationState(workspaceId, state)).rejects.toThrow("Invalid or expired");
  });

  it("rejects another session belonging to the same user", async () => {
    const { workspaceId, session, user } = await setup();
    const state = await start(workspaceId);
    const second = await prisma.session.create({
      data: { userId: user.id, sessionToken: randomUUID(), expires: session.expires },
    });
    getAll.mockReturnValue([cookie(second.sessionToken)]);
    await expect(consumeInstallationState(workspaceId, state)).rejects.toThrow("Invalid or expired");
    await prisma.session.delete({ where: { id: session.id } });
    expect(await states.count()).toBe(0);
  });

  it("rejects missing, ambiguous, foreign and expired sessions", async () => {
    const { workspaceId, session, user } = await setup();
    const other = await createWorkspaceFixture("b");
    getAll.mockReturnValueOnce([]).mockReturnValueOnce([cookie("x"), cookie("y")]);
    await expect(start(workspaceId)).rejects.toThrow("Authentication required");
    await expect(start(workspaceId)).rejects.toThrow("Authentication required");
    authenticateAs(other.user);
    await expect(start(other.workspace.id)).rejects.toThrow("Authentication required");
    authenticateAs(user);
    await prisma.session.update({ where: { id: session.id }, data: { expires: new Date(0) } });
    await expect(start(workspaceId)).rejects.toThrow("Authentication required");
    expect(await states.count()).toBe(0);
  });

  it("binds the state to one workspace even for a shared admin", async () => {
    const { workspaceId, user } = await setup();
    const other = await createWorkspaceFixture("b");
    await expect(start(other.workspace.id)).rejects.toThrow("Forbidden");
    await prisma.membership.create({
      data: { workspaceId: other.workspace.id, userId: user.id, role: "ADMIN" },
    });
    const state = await start(other.workspace.id);
    await expect(consumeInstallationState(workspaceId, state)).rejects.toThrow("Invalid or expired");
    await consumeInstallationState(other.workspace.id, state);
  });

  it("rechecks permission and clears pending state on membership removal", async () => {
    const { workspaceId, user } = await setup();
    const state = await start(workspaceId);
    const where = { userId_workspaceId: { workspaceId, userId: user.id } };
    await prisma.membership.update({ where, data: { role: "MEMBER" } });
    await expect(start(workspaceId)).rejects.toThrow("Forbidden");
    await expect(consumeInstallationState(workspaceId, state)).rejects.toThrow("Forbidden");
    await prisma.membership.delete({ where });
    expect(await states.count()).toBe(0);
  });
});
