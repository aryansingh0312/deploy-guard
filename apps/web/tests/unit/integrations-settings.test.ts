import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import IntegrationsPage from "@/app/(workspace)/dashboard/settings/integrations/page";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import type { WorkspaceRole } from "@/types/workspace";

vi.mock("@/lib/dal/workspaces", () => ({ getCurrentWorkspace: vi.fn() }));

async function renderSettings(role: WorkspaceRole) {
  vi.mocked(getCurrentWorkspace).mockResolvedValue({
    id: "workspace", name: "Workspace", slug: "workspace", role,
  });
  return renderToStaticMarkup(await IntegrationsPage());
}

describe("GitHub integration settings", () => {
  it.each(["OWNER", "ADMIN"] as const)("keeps connection disabled for %s", async (role) => {
    const html = await renderSettings(role);
    expect(html).toContain("Not connected");
    expect(html).toMatch(/<button[^>]*\sdisabled[^>]*>Connect GitHub<\/button>/);
    expect(html).toContain("installation is unavailable");
  });

  it("explains the permission requirement without offering members an action", async () => {
    const html = await renderSettings("MEMBER");
    expect(html).toContain("Not connected");
    expect(html).toContain("owners and admins");
    expect(html).not.toContain("<button");
  });
});
