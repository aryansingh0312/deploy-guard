"use server";

import { z } from "zod";
import { dependencyKind } from "@/lib/ci/features";
import { getCurrentWorkspace, requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";
import { collectPullChanges } from "@/lib/services/pull-changes.service";

export async function checkDependencyPaths(snapshotId: string) {
  const { id: workspaceId } = await getCurrentWorkspace();
  const unavailable = { status: "unavailable" } as const;
  if (!z.cuid().safeParse(snapshotId).success) return unavailable;
  try {
    await requireWorkspacePermission(workspaceId, "assessment:read");
    await requireWorkspacePermission(workspaceId, "repository:connect");
    const snapshot = await prisma.featureSnapshot.findFirst({
      where: { id: snapshotId, repository: { workspaceId }, schemaVersion: 1,
        assessment: { is: { stage: "PRE_RUN" } } },
      select: { repositoryId: true, pullNumber: true, pullBaseSha: true, pullHeadSha: true },
    });
    if (!snapshot?.pullNumber || !snapshot.pullBaseSha || !snapshot.pullHeadSha) return unavailable;
    const pull = await prisma.pullRequest.findFirst({
      where: { repositoryId: snapshot.repositoryId, repository: { workspaceId },
        number: snapshot.pullNumber, headSha: snapshot.pullHeadSha },
      select: { id: true },
    });
    if (!pull) return unavailable;
    const result = await collectPullChanges(workspaceId, pull.id);
    if (result.status === "unavailable" || result.baseSha !== snapshot.pullBaseSha ||
      result.headSha !== snapshot.pullHeadSha) return unavailable;

    const paths: { path: string; kind: string; change: string }[] = [];
    for (const file of result.files) {
      const kind = dependencyKind(file.path);
      if (kind) paths.push({ path: file.path, kind, change: file.status });
      if (file.status === "renamed" && file.previousPath) {
        const previous = dependencyKind(file.previousPath);
        if (previous) paths.push({ path: file.previousPath, kind: previous, change: "renamed from" });
      }
    }
    return { status: result.status, paths: paths.slice(0, 50), truncated: paths.length > 50 };
  } catch {
    return unavailable;
  }
}
