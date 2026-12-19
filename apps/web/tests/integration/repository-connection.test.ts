import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { connectSelectedRepositories } from "@/actions/repositories";
import { getGitHubAppConfig } from "@/lib/github/config";
import { prisma } from "@/lib/prisma";
import { connectRepositories, discoverRepositories } from "@/lib/services/repository-connection.service";
import { initialActionState } from "@/types/action";
import { authenticateAs, createWorkspaceFixture, createWorkflowFixture } from "../helpers/fixtures";

vi.mock("@/lib/github/config", () => ({ getGitHubAppConfig: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const http = vi.fn<typeof fetch>();
const repo = {
  id: 501, owner: { id: 42 }, name: "demo", full_name: "dev/demo",
  private: true, default_branch: "trunk", description: null, ignored: "private-extra",
};

function activeInstallation() {
  return Response.json({
    id: 101, app_id: 123, target_type: "User", suspended_at: null,
    account: { id: 42, login: "dev", type: "User" },
  });
}

function respond(repositories: unknown[] = [repo], total = repositories.length) {
  http.mockResolvedValueOnce(activeInstallation());
  http.mockResolvedValueOnce(Response.json({
    token: "temporary", expires_at: new Date(Date.now() + 3600000).toISOString(),
  })).mockResolvedValueOnce(Response.json({ repositories, total_count: total }));
}

function form(bindingId: string, ...ids: string[]) {
  const data = new FormData();
  data.set("bindingId", bindingId);
  data.set("page", "1");
  ids.forEach((id) => data.append("repositoryId", id));
  return data;
}

async function setup(key = "a", installationId = "101") {
  const { user, workspace, repository } = await createWorkspaceFixture(key);
  authenticateAs(user);
  const workspaceId = workspace.id;
  const binding = await prisma.gitHubInstallation.create({ data: {
    workspaceId, installationId, accountId: "42", accountLogin: "dev",
    accountType: "USER", lastVerifiedAt: new Date(), status: "ACTIVE",
  } });
  return { workspaceId, user, repository, binding };
}

beforeEach(() => {
  vi.stubGlobal("fetch", http.mockReset());
  vi.mocked(getGitHubAppConfig).mockReturnValue({
    privateKey, appId: "123", clientId: "fixture", slug: "fixture", clientSecret: "unused",
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("repository connection", () => {
  it("lists only safe fields and requests metadata-only access on the requested page", async () => {
    const { workspaceId, binding } = await setup();
    respond([repo], 26);
    expect(await discoverRepositories(workspaceId, 2)).toEqual({
      bindingId: binding.id, total: 26, options: [{
        githubId: "501", fullName: "dev/demo", defaultBranch: "trunk",
        isPrivate: true, availability: "available",
      }],
    });
    expect(JSON.parse(String(http.mock.calls[1][1]?.body))).toEqual({ permissions: { metadata: "read" } });
    const [url, init] = http.mock.calls[2];
    expect(url).toBe("https://api.github.com/installation/repositories?per_page=25&page=2");
    expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer temporary");
  });

  it("persists only GitHub metadata and refreshes the dashboard via the action", async () => {
    const { workspaceId, user, binding } = await setup();
    await prisma.workspace.update({ where: { id: workspaceId }, data: { personalOwnerId: user.id } });
    const input = form(binding.id, "501", "501", "502");
    input.set("fullName", "untrusted");
    input.set("workspaceId", "foreign");
    respond([repo, { ...repo, id: 502, private: false }]);
    await connectSelectedRepositories(initialActionState, input);
    expect(revalidatePath).toHaveBeenCalledWith("/dashboard", "layout");
    expect(redirect).toHaveBeenCalledWith("/dashboard/repositories");
    expect(await prisma.repository.count({ where: { workspaceId, githubInstallationId: binding.id } })).toBe(2);
    expect(await prisma.repository.findFirst({ where: { workspaceId, githubId: "501" } })).toMatchObject({
      fullName: "dev/demo", isPrivate: true, defaultBranch: "trunk", githubInstallationId: binding.id,
    });
    respond();
    expect((await discoverRepositories(workspaceId, 1))?.options[0].availability).toBe("connected");
  });

  it("preserves legacy identity and workflow history on reconnection", async () => {
    const { workspaceId, repository, binding } = await setup();
    await prisma.repository.update({ where: { id: repository.id }, data: { githubId: "501" } });
    const run = await createWorkflowFixture(repository.id, "old", "SUCCESS", 123);
    respond();
    await connectRepositories(workspaceId, form(binding.id, "501"));
    expect(await prisma.repository.findUnique({ where: { id: repository.id } })).toMatchObject({
      name: repo.name, githubInstallationId: binding.id,
    });
    expect(await prisma.workflowRun.findUnique({ where: { id: run.id } })).toEqual(run);
  });

  it("does not duplicate rows on concurrent retries", async () => {
    const { workspaceId, binding } = await setup();
    http.mockImplementation(async (url) => String(url).endsWith("/installations/101")
      ? activeInstallation()
      : String(url).endsWith("access_tokens")
      ? Response.json({ token: "fixture", expires_at: "2099-01-01T00:00:00Z" })
      : Response.json({ repositories: [repo], total_count: 1 }));
    const save = () => connectRepositories(workspaceId, form(binding.id, "501"));
    await Promise.all([save(), save()]);
    expect(await prisma.repository.count({ where: { workspaceId, githubId: "501" } })).toBe(1);
  });

  it("rejects the whole batch when a grant disappears after discovery", async () => {
    const { workspaceId, binding } = await setup();
    respond([repo, { ...repo, id: 502 }]);
    await discoverRepositories(workspaceId, 1);
    respond();
    await expect(connectRepositories(workspaceId, form(binding.id, "501", "502")))
      .rejects.toThrow("access changed");
    expect(await prisma.repository.count({ where: { githubInstallationId: binding.id } })).toBe(0);
  });

  it("refuses foreign workspaces and bindings before requesting a token", async () => {
    const a = await setup();
    const b = await setup("b", "102");
    authenticateAs(a.user);
    await expect(discoverRepositories(b.workspaceId, 1)).rejects.toThrow("Forbidden");
    await expect(connectRepositories(a.workspaceId, form(b.binding.id, "501"))).rejects.toThrow("unavailable");
    expect(http).not.toHaveBeenCalled();
  });

  it("blocks members from discovery and writes", async () => {
    const { workspaceId, binding } = await setup();
    await prisma.membership.updateMany({ where: { workspaceId }, data: { role: "MEMBER" } });
    await expect(discoverRepositories(workspaceId, 1)).rejects.toThrow("Forbidden");
    await expect(connectRepositories(workspaceId, form(binding.id, "501"))).rejects.toThrow("Forbidden");
    expect(http).not.toHaveBeenCalled();
  });

  it("returns no connection for revoked installations", async () => {
    const { workspaceId, binding } = await setup();
    await prisma.gitHubInstallation.update({ where: { id: binding.id }, data: { status: "REVOKED" } });
    expect(await discoverRepositories(workspaceId, 1)).toBeNull();
    await expect(connectRepositories(workspaceId, form(binding.id, "501"))).rejects.toThrow("unavailable");
    expect(http).not.toHaveBeenCalled();
  });

  it.each(["membership", "installation"])("rechecks %s after fetching GitHub grants", async (change) => {
    const { workspaceId, binding } = await setup();
    http.mockResolvedValueOnce(activeInstallation());
    http.mockResolvedValueOnce(Response.json({ token: "fixture", expires_at: "2099-01-01T00:00:00Z" }))
      .mockImplementationOnce(async () => {
        if (change === "membership") {
          await prisma.membership.updateMany({ where: { workspaceId }, data: { role: "MEMBER" } });
        } else {
          await prisma.gitHubInstallation.update({ where: { id: binding.id }, data: { status: "SUSPENDED" } });
        }
        return Response.json({ total_count: 1, repositories: [repo] });
      });
    await expect(connectRepositories(workspaceId, form(binding.id, "501"))).rejects.toThrow("permission changed");
    expect(await prisma.repository.count({ where: { githubInstallationId: binding.id } })).toBe(0);
  });

  it("rolls back new rows if a legacy link belongs to another installation", async () => {
    const { workspaceId, binding, repository } = await setup();
    const other = await prisma.gitHubInstallation.create({ data: {
      workspaceId, installationId: "202", accountId: "42", accountLogin: "dev",
      accountType: "USER", lastVerifiedAt: new Date(), status: "REVOKED",
    } });
    await prisma.repository.update({ where: { id: repository.id },
      data: { githubId: "502", githubInstallationId: other.id } });
    respond([repo, { ...repo, id: 502 }]);
    await expect(connectRepositories(workspaceId, form(binding.id, "501", "502")))
      .rejects.toThrow("different installation");
    expect(await prisma.repository.count({ where: { workspaceId } })).toBe(1);
  });

  it("rejects empty, malformed and oversized selections without GitHub requests", async () => {
    const { workspaceId, binding } = await setup();
    for (const ids of [[], ["x"], ["01"], Array(26).fill("501")]) {
      await expect(connectRepositories(workspaceId, form(binding.id, ...ids))).rejects.toThrow("Select");
    }
    expect(http).not.toHaveBeenCalled();
  });

  it("distinguishes empty results from malformed data and owner mismatch", async () => {
    const { workspaceId } = await setup();
    respond([]);
    expect(await discoverRepositories(workspaceId, 1)).toMatchObject({ total: 0, options: [] });
    respond([{}]);
    await expect(discoverRepositories(workspaceId, 1)).rejects.toThrow("Invalid GitHub");
    respond([{ ...repo, owner: { id: 99 } }]);
    await expect(discoverRepositories(workspaceId, 1)).rejects.toThrow("different repository owner");
  });
});
