import { createHash, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as install } from "@/app/api/github/install/callback/route";
import { GET as authorize } from "@/app/api/github/authorize/callback/route";
import { createInstallationUrl } from "@/lib/services/github-installation.service";
import { getGitHubIntegrationStatus } from "@/lib/dal/github-installations";
import { prisma } from "@/lib/prisma";
import { authenticateAs, createWorkspaceFixture } from "../helpers/fixtures";

const { getAll } = vi.hoisted(() => ({ getAll: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll }) }));
vi.mock("@/lib/github/config", () => ({
  getGitHubAppConfig: () => ({
    appId: "123", slug: "fixture", clientId: "client", clientSecret: "fixture-secret",
  }),
  githubCallbackUri: () => "http://localhost:3000/api/github/authorize/callback",
}));

const settings = "/dashboard/settings/integrations";
const failure = settings + "?github=failed";
const http = vi.fn<typeof fetch>();
const installation = {
  id: 101, app_id: 123, target_type: "User", suspended_at: null,
  account: { id: 42, login: "octo", type: "User" },
};

beforeEach(() => {
  http.mockReset();
  vi.stubGlobal("fetch", http);
});
afterEach(() => { vi.unstubAllGlobals(); });

async function setup() {
  const { workspace, user } = await createWorkspaceFixture("owner");
  authenticateAs(user);
  await prisma.workspace.update({ where: { id: workspace.id }, data: { personalOwnerId: user.id } });
  await prisma.account.create({
    data: { userId: user.id, provider: "github", providerAccountId: "42", type: "oauth" },
  });
  const session = await prisma.session.create({
    data: { userId: user.id, sessionToken: randomUUID(), expires: new Date(Date.now() + 3600000) },
  });
  getAll.mockReturnValue([{ name: "authjs.session-token", value: session.sessionToken }]);
  return { workspace, user, session };
}

async function begin(workspaceId: string) {
  const start = new URL(await createInstallationUrl(workspaceId));
  const state = start.searchParams.get("state");
  const setupUrl = "https://local/api/github/install/callback?installation_id=101&setup_action=install&state=" + state;
  const response = await install(new Request(setupUrl));
  expect(response.status).toBe(303);
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  const url = new URL(response.headers.get("location") ?? "");
  expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
  expect(url.searchParams.get("state")).not.toBe(state);
  const callback = "https://local/api/github/authorize/callback?code=fixture&state=" + url.searchParams.get("state");
  return { url, callback, setupUrl };
}

function mockResponses(entry: unknown = installation, userId = 42) {
  http.mockResolvedValueOnce(Response.json({ access_token: "fixture-token" }))
    .mockResolvedValueOnce(Response.json({ id: userId }))
    .mockResolvedValueOnce(Response.json({ installations: [entry] }));
}

async function finish(url: string) {
  const response = await authorize(new Request(url));
  expect(response.headers.get("cache-control")).toBe("no-store");
  return response.headers.get("location");
}

describe("GitHub App callbacks", () => {
  it("checks PKCE, binds once and rejects concurrent replay", async () => {
    const { workspace } = await setup();
    const { url, callback, setupUrl } = await begin(workspace.id);
    expect((await install(new Request(setupUrl))).headers.get("location")).toBe(failure);
    mockResponses();
    const results = await Promise.all([finish(callback), finish(callback)]);
    expect(results.sort()).toEqual([settings, failure]);
    expect(http).toHaveBeenCalledTimes(3);
    const [endpoint, options] = http.mock.calls[0];
    expect(endpoint).toBe("https://github.com/login/oauth/access_token");
    expect(options).toMatchObject({ method: "POST", redirect: "error", cache: "no-store" });
    const form = new URLSearchParams(String(options?.body));
    expect(form.get("redirect_uri")).toBe(url.searchParams.get("redirect_uri"));
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url"))
      .toBe(url.searchParams.get("code_challenge"));
    expect(http.mock.calls[1][0]).toBe("https://api.github.com/user");
    expect(http.mock.calls[2][0]).toContain("https://api.github.com/user/installations?");
    expect(await prisma.gitHubInstallationState.count()).toBe(0);
    expect(await prisma.gitHubInstallation.findMany()).toMatchObject([{
      workspaceId: workspace.id, installationId: "101", accountId: "42", status: "ACTIVE",
    }]);
    mockResponses();
    expect(await finish((await begin(workspace.id)).callback)).toBe(settings);
    expect(await prisma.gitHubInstallation.count()).toBe(1);
    expect(await getGitHubIntegrationStatus(workspace.id)).toMatchObject({
      status: "connected", accountLogin: "octo",
    });
  });

  it("rejects an OAuth callback in a different session for the same user", async () => {
    const { workspace, user, session } = await setup();
    const { callback } = await begin(workspace.id);
    const second = await prisma.session.create({
      data: { userId: user.id, sessionToken: randomUUID(), expires: session.expires },
    });
    getAll.mockReturnValue([ { name: "authjs.session-token", value: second.sessionToken } ]);
    expect(await finish(callback)).toBe(failure);
    expect(http).not.toHaveBeenCalled();
  });

  it("finds a valid personal installation beyond page one", async () => {
    const { workspace } = await setup();
    http.mockResolvedValueOnce(Response.json({ access_token: "fixture-token" }))
      .mockResolvedValueOnce(Response.json({ id: 42 }))
      .mockResolvedValueOnce(Response.json({ installations: Array(100).fill({ ...installation, id: 999 }) }))
      .mockResolvedValueOnce(Response.json({ installations: [installation] }));
    expect(await finish((await begin(workspace.id)).callback)).toBe(settings);
    expect(http.mock.calls[3][0]).toContain("&page=2");
  });

  it.each([
    ["other installation", { ...installation, id: 102 }],
    ["other app", { ...installation, app_id: 999 }],
    ["other account", { ...installation, account: { ...installation.account, id: 88 } }],
    ["organization", { ...installation, target_type: "Organization" }],
    ["suspension", { ...installation, suspended_at: new Date().toISOString() }],
    ["invalid response", {}],
  ])("rejects %s", async (_, entry) => {
    const { workspace } = await setup();
    mockResponses(entry);
    expect(await finish((await begin(workspace.id)).callback)).toBe(failure);
    expect(await prisma.gitHubInstallation.count()).toBe(0);
  });

  it("rejects a different GitHub identity before listing installations", async () => {
    const { workspace } = await setup();
    mockResponses(installation, 99);
    expect(await finish((await begin(workspace.id)).callback)).toBe(failure);
    expect(http).toHaveBeenCalledTimes(2);
    expect(await prisma.gitHubInstallation.count()).toBe(0);
  });

  it("rejects altered state, duplicate parameters, denied consent and substituted IDs", async () => {
    const { workspace } = await setup();
    const { callback } = await begin(workspace.id);
    for (const suffix of ["x", "&state=again", "&code=twice", "&error=access_denied", "&installation_id=999"]) {
      expect(await finish(callback + suffix)).toBe(failure);
    }
    await prisma.gitHubInstallationState.updateMany({ data: { expiresAt: new Date(0) } });
    expect(await finish(callback)).toBe(failure);
    expect(http).not.toHaveBeenCalled();
  });

  it("rejects malformed setup requests and out-of-order authorization", async () => {
    const { workspace } = await setup();
    const state = new URL(await createInstallationUrl(workspace.id)).searchParams.get("state");
    const base = "https://local/?state=" + state;
    for (const suffix of ["", "&installation_id=abc", "&installation_id=1&installation_id=2",
      "&installation_id=1&setup_action=request", "&installation_id=1&state=other"]) {
      expect((await install(new Request(base + suffix))).headers.get("location")).toBe(failure);
    }
    expect(await finish(base + "&code=fixture")).toBe(failure);
    expect(http).not.toHaveBeenCalled();
  });

  it("rejects an installation already claimed by another workspace", async () => {
    const { workspace } = await setup();
    const other = await createWorkspaceFixture("other");
    await prisma.gitHubInstallation.create({ data: {
      workspaceId: other.workspace.id, installationId: "101", accountId: "42", accountLogin: "original",
      accountType: "USER", status: "ACTIVE", lastVerifiedAt: new Date(),
    } });
    mockResponses();
    expect(await finish((await begin(workspace.id)).callback)).toBe(failure);
    expect(await prisma.gitHubInstallation.findMany()).toMatchObject([{
      workspaceId: other.workspace.id, accountLogin: "original",
    }]);
  });

  it.each(["membership", "session", "account"])("checks %s again after GitHub responds", async (change) => {
    const { workspace, session, user } = await setup();
    const { callback } = await begin(workspace.id);
    http.mockImplementationOnce(async () => {
      if (change === "session") await prisma.session.delete({ where: { id: session.id } });
      if (change === "account") await prisma.account.deleteMany({ where: { userId: user.id } });
      if (change === "membership") await prisma.membership.updateMany({
        where: { userId: user.id }, data: { role: "MEMBER" },
      });
      return Response.json({ access_token: "fixture-token" });
    }).mockResolvedValueOnce(Response.json({ id: 42 }))
      .mockResolvedValueOnce(Response.json({ installations: [installation] }));
    expect(await finish(callback)).toBe(failure);
    expect(await prisma.gitHubInstallation.count()).toBe(0);
  });

  it("does not forward provider errors or allow a failed code exchange to replay", async () => {
    const { workspace } = await setup();
    const { callback } = await begin(workspace.id);
    http.mockResolvedValueOnce(Response.json({ error: "bad_verification_code" }));
    expect(await finish(callback)).toBe(failure);
    expect(await finish(callback)).toBe(failure);
    expect(http).toHaveBeenCalledTimes(1);
  });
});
