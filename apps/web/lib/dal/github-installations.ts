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
  const bindings = await prisma.gitHubInstallation.findMany({
    where: { workspaceId, accountType: "USER" },
    orderBy: { lastVerifiedAt: "desc" },
    select: { status: true, accountLogin: true, lastVerifiedAt: true },
  });
  const active = bindings.find((binding) => binding.status === "ACTIVE");
  if (active) {
    return { status: "connected", accountLogin: active.accountLogin, lastVerifiedAt: active.lastVerifiedAt };
  }
  const latest = bindings[0];
  if (!latest) return { status: "disconnected" };
  return {
    status: latest.status === "SUSPENDED" ? "suspended" : "revoked",
    accountLogin: latest.accountLogin,
  };
}

// Local eligibility only. GitHub must still authorize each installation token.
export async function getActiveInstallation(workspaceId: string, id: string) {
  await requireWorkspacePermission(workspaceId, "repository:connect");

  return prisma.gitHubInstallation.findFirst({
    where: { workspaceId, id, status: "ACTIVE" },
    select: { installationId: true, accountId: true, accountLogin: true },
  });
}
