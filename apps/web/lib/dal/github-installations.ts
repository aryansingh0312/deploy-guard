import "server-only";

import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";

// Local eligibility only. GitHub must still authorize each installation token.
export async function getActiveInstallation(workspaceId: string, id: string) {
  await requireWorkspacePermission(workspaceId, "repository:connect");

  return prisma.gitHubInstallation.findFirst({
    where: { workspaceId, id, status: "ACTIVE" },
    select: { installationId: true, accountId: true, accountLogin: true },
  });
}
