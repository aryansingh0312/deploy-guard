import "server-only";

import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";
import { getGitHubAppConfig, githubCallbackUri } from "@/lib/github/config";
import type { GitHubIntegrationStatus } from "@/types/integration";

export async function getGitHubIntegrationStatus(workspaceId: string): Promise<GitHubIntegrationStatus> {
  await requireWorkspacePermission(workspaceId, "repository:read");
  try {
    getGitHubAppConfig();
    githubCallbackUri();
  } catch {
    return { status: "unavailable" };
  }
  const binding = await prisma.gitHubInstallation.findFirst({
    where: { workspaceId, status: "ACTIVE", accountType: "USER" },
    orderBy: { lastVerifiedAt: "desc" },
    select: { accountLogin: true, lastVerifiedAt: true },
  });
  return binding ? { status: "connected", ...binding } : { status: "disconnected" };
}

// Local eligibility only. GitHub must still authorize each installation token.
export async function getActiveInstallation(workspaceId: string, id: string) {
  await requireWorkspacePermission(workspaceId, "repository:connect");

  return prisma.gitHubInstallation.findFirst({
    where: { workspaceId, id, status: "ACTIVE" },
    select: { installationId: true, accountId: true, accountLogin: true },
  });
}
