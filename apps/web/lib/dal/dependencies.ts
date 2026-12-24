import "server-only";

import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";
import { getSingleParam, parsePage, type SearchParams } from "@/lib/search-params";

export async function getDependencyHistory(workspaceId: string, params: SearchParams) {
  await requireWorkspacePermission(workspaceId, "assessment:read");
  await requireWorkspacePermission(workspaceId, "repository:read");
  const changed = getSingleParam(params.view) === "changed";
  const where = {
    repository: { workspaceId }, assessment: { is: { stage: "PRE_RUN" } },
    schemaVersion: 1, dependencies: changed ? true : undefined,
  };
  const pageSize = 10;
  const total = await prisma.featureSnapshot.count({ where });
  const totalPages = Math.ceil(total / pageSize);
  const page = Math.min(parsePage(params.page), totalPages || 1);
  const items = await prisma.featureSnapshot.findMany({
    where, orderBy: [{ cutoff: "desc" }, { id: "desc" }], take: pageSize, skip: (page - 1) * pageSize,
    select: {
      id: true, githubRunId: true, cutoff: true, pullNumber: true, dependencies: true, coverage: true,
      pullBaseSha: true, pullHeadSha: true, repository: { select: { id: true, fullName: true } },
    },
  });
  return { items, changed, page, pageSize, total, totalPages };
}
