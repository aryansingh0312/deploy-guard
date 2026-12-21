import "server-only";

import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { assessPreRun } from "@/lib/ci/rules";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";
import { getSingleParam, parsePage, type SearchParams } from "@/lib/search-params";

const severity = z.enum(["low", "medium", "unknown"]);
const inputs = z.object({
  schemaVersion: z.literal(1),
  coverage: z.enum(["complete", "partial", "unavailable"]),
  ci: z.boolean().nullable(),
  dependencies: z.boolean().nullable(),
  churn: z.int().nonnegative().nullable(),
});

export async function getAssessments(workspaceId: string, params: SearchParams = {}) {
  await requireWorkspacePermission(workspaceId, "assessment:read");
  const repositoryId = getSingleParam(params.repository) || undefined;
  const filter = severity.safeParse(getSingleParam(params.severity)).data;
  const repositories = await prisma.repository.findMany({
    where: { workspaceId }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true },
  });
  const pageSize = 5;
  const where = {
    stage: "PRE_RUN", severity: filter, snapshot: { repositoryId, repository: { workspaceId } },
  };
  const total = await prisma.riskAssessment.count({ where });
  const totalPages = Math.ceil(total / pageSize);
  const page = Math.min(parsePage(params.page), totalPages || 1);
  const rows = await prisma.riskAssessment.findMany({
    where, take: pageSize, skip: (page - 1) * pageSize,
    orderBy: [{ snapshot: { cutoff: "desc" } }, { snapshotId: "desc" }],
    select: {
      snapshotId: true, severity: true, ruleVersion: true, findings: true,
      snapshot: { select: {
        repository: { select: { id: true, fullName: true } }, cutoff: true, githubRunId: true,
        headSha: true, pullNumber: true, trigger: true, schemaVersion: true,
        coverage: true, filesChanged: true, churn: true, ci: true, dependencies: true,
      } },
    },
  });

  const items = rows.map(({ snapshotId, snapshot, ruleVersion, severity, findings }) => {
    const { repository, cutoff, githubRunId, headSha, pullNumber, trigger, filesChanged } = snapshot;
    const parsed = inputs.safeParse({ ...snapshot, churn: snapshot.churn === null ? null : Number(snapshot.churn) });
    // Replay v1 and require an exact match before exposing any stored JSON to the UI.
    const replay = parsed.success && ruleVersion === 1
      ? { ...assessPreRun(parsed.data), evidence: parsed.data, filesChanged } : null;
    const report = replay && replay.severity === severity && isDeepStrictEqual(replay.findings, findings)
      ? replay : null;
    return { id: snapshotId, repository, cutoff, githubRunId, headSha, pullNumber, trigger, report };
  });
  return { items, repositories, repositoryId, severity: filter, page, pageSize, total, totalPages };
}

export type AssessmentItem = Awaited<ReturnType<typeof getAssessments>>["items"][number];
