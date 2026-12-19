import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import IntegrationsPage from "@/app/(workspace)/dashboard/settings/integrations/page";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { getGitHubIntegrationStatus } from "@/lib/dal/github-installations";
import type { WorkspaceRole } from "@/types/workspace";

vi.mock("@/lib/dal/workspaces", () => ({ getCurrentWorkspace: vi.fn() }));
vi.mock("@/lib/dal/github-installations", () => ({ getGitHubIntegrationStatus: vi.fn() }));
vi.mock("@/actions/github", () => ({ startGitHubInstallation: vi.fn(), checkGitHubAccess: vi.fn() }));

async function renderSettings(role: WorkspaceRole) {
  vi.mocked(getCurrentWorkspace).mockResolvedValue({
    id: "workspace", name: "Workspace", slug: "workspace", role,
  });
  return renderToStaticMarkup(await IntegrationsPage({ searchParams: Promise.resolve({ github: "success" }) }));
}

describe("GitHub integration settings", () => {
  it.each(["OWNER", "ADMIN"] as const)("offers connection to %s when configured", async (role) => {
    vi.mocked(getGitHubIntegrationStatus).mockResolvedValue({ status: "disconnected" });
    const html = await renderSettings(role);
    expect(html).toContain("Not connected");
    expect(html).toContain("Connect GitHub");
    expect(html).toMatch(/<button[^>]*>Connect GitHub<\/button>/);
    expect(html).not.toMatch(/<button[^>]*\sdisabled(?:=|\s|>)/);
  });

  it("keeps connection disabled when configuration is unavailable", async () => {
    vi.mocked(getGitHubIntegrationStatus).mockResolvedValue({ status: "unavailable" });
    const html = await renderSettings("OWNER");
    expect(html).toMatch(/<button[^>]*\sdisabled[^>]*>Connect GitHub<\/button>/);
    expect(html).toContain("installation is unavailable");
  });

  it("explains the permission requirement without offering members an action", async () => {
    vi.mocked(getGitHubIntegrationStatus).mockResolvedValue({ status: "disconnected" });
    const html = await renderSettings("MEMBER");
    expect(html).toContain("Not connected");
    expect(html).toContain("owners and admins");
    expect(html).not.toContain("<button");
  });

  it("shows a verified account without implying repository sync", async () => {
    vi.mocked(getGitHubIntegrationStatus).mockResolvedValue({
      status: "connected", accountLogin: "octo", lastVerifiedAt: new Date(),
    });
    const html = await renderSettings("OWNER");
    expect(html).toContain("@octo");
    expect(html).toContain("Last verified");
    expect(html).toContain("View repositories");
    expect(html).toContain("Check GitHub access");
    expect(await renderSettings("MEMBER")).not.toContain("Check GitHub access");
    expect(html).not.toContain("Connect GitHub");
  });

  it("shows suspension without inviting a duplicate installation", async () => {
    vi.mocked(getGitHubIntegrationStatus).mockResolvedValue({ status: "suspended", accountLogin: "octo" });
    const html = await renderSettings("OWNER");
    expect(html).toContain("Suspended");
    expect(html).toContain("Check GitHub access");
    expect(html).not.toContain("Connect GitHub");
  });

  it("offers reconnection after revocation only to permitted roles", async () => {
    vi.mocked(getGitHubIntegrationStatus).mockResolvedValue({ status: "revoked", accountLogin: "octo" });
    expect(await renderSettings("OWNER")).toContain("Connect GitHub");
    const html = await renderSettings("MEMBER");
    expect(html).toContain("Revoked");
    expect(html).not.toContain("Connect GitHub");
  });
});
