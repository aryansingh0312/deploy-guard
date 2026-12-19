import "server-only";

import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";
import { getGitHubAppConfig, githubCallbackUri } from "@/lib/github/config";
import type { GitHubIntegrationStatus } from "@/types/integration";

// A new personal installation can coexist with retained historical bindings.
export async function getCurrentPersonalInstallation(workspaceId: string) {
  await requireWorkspacePermission(workspaceId, "repository:read");
  const bindings = await prisma.gitHubInstallation.findMany({
    where: { workspaceId, accountType: "USER" },
    orderBy: [{ lastVerifiedAt: "desc" }, { id: "desc" }],
    select: {
      id: true, installationId: true, accountId: true, status: true,
      accountLogin: true, lastVerifiedAt: true, updatedAt: true,
    },
  });
  return bindings.find((item) => item.status === "ACTIVE")
    ?? bindings.find((item) => item.status === "SUSPENDED")
    ?? bindings[0];
}

export async function getGitHubIntegrationStatus(workspaceId: string): Promise<GitHubIntegrationStatus> {
  const latest = await getCurrentPersonalInstallation(workspaceId);
  try {
    getGitHubAppConfig();
    githubCallbackUri();
  } catch {
    return { status: "unavailable" };
  }
  if (!latest) return { status: "disconnected" };
  if (latest.status === "ACTIVE") {
    return { status: "connected", accountLogin: latest.accountLogin, lastVerifiedAt: latest.lastVerifiedAt };
  }
  return {
    status: latest.status === "SUSPENDED" ? "suspended" : "revoked",
    accountLogin: latest.accountLogin,
  };
}

// Local eligibility only. GitHub must still authorize each installation token.
export async function getActiveInstallation(workspaceId: string, id: string) {
  const member = await requireWorkspacePermission(workspaceId, "repository:connect");

  return prisma.gitHubInstallation.findFirst({
    where: {
      workspaceId, id, status: "ACTIVE", accountType: "USER",
      // The permission helper may reuse a request-scoped membership lookup.
      workspace: { memberships: { some: {
        id: member.id, userId: member.userId, role: member.role,
      } } },
    },
    select: { installationId: true, accountId: true, accountLogin: true },
  });
}
