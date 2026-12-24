import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { predictionSummary } from "@/lib/dal/assessments";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { parsePage, type SearchParams } from "@/lib/search-params";
import type { WorkflowConclusion, WorkflowStatus } from "@/types/workflow-run";

type Counts = {
  total: number; checked: number; unavailable: number; errors: number;
  outcomes: number; pairs: number;
};
type History = {
  id: string; repositoryId: string; fullName: string; githubRunId: string; cutoff: Date;
  status: WorkflowStatus | null; conclusion: WorkflowConclusion | null;
  evaluationAttempt: number | null; recordedAt: Date | null;
  predictionStatus: string | null; reason: string | null;
};

export async function getModelAnalytics(workspaceId: string, params: SearchParams) {
  await requireWorkspacePermission(workspaceId, "assessment:read");
  await requireWorkspacePermission(workspaceId, "repository:read");
  // A retry replaces the displayed check, never the sample. Retain missing checks and outcomes.
  const scope = Prisma.sql`
    FROM "FeatureSnapshot" s
    JOIN "Repository" r ON r.id = s."repositoryId"
    LEFT JOIN LATERAL (
      SELECT "evaluationAttempt", "recordedAt", status, reason, probability
      FROM "Prediction" WHERE "snapshotId" = s.id
      ORDER BY "evaluationAttempt" DESC LIMIT 1
    ) p ON true
    LEFT JOIN "WorkflowRun" w ON w."repositoryId" = s."repositoryId"
      AND w."githubRunId" = s."githubRunId" AND w.attempt = s.attempt AND w."headSha" = s."headSha"
    WHERE r."workspaceId" = ${workspaceId} AND s.attempt = 1
  `;
  const binary = Prisma.sql`w.status = 'COMPLETED' AND w.conclusion IN ('SUCCESS', 'FAILURE')`;
  return prisma.$transaction(async tx => {
    const [counts] = await tx.$queryRaw<Counts[]>`
      SELECT count(*)::int AS total, count(p.status)::int AS checked,
        (count(*) FILTER (WHERE p.status = 'UNAVAILABLE'))::int AS unavailable,
        (count(*) FILTER (WHERE p.status = 'ERROR'))::int AS errors,
        (count(*) FILTER (WHERE ${binary}))::int AS outcomes,
        (count(p.probability) FILTER (WHERE ${binary} AND p."recordedAt" >= s.cutoff
          AND p."recordedAt" < w."startedAt"))::int AS pairs
      ${scope}
    `;
    const pageSize = 10;
    const totalPages = Math.ceil(counts.total / pageSize);
    const page = Math.min(parsePage(params.page), totalPages || 1);
    const rows = await tx.$queryRaw<History[]>`
      SELECT s.id, s."repositoryId", r."fullName", s."githubRunId", s.cutoff,
        w.status, w.conclusion, p."evaluationAttempt", p."recordedAt", p.status AS "predictionStatus", p.reason
      ${scope} ORDER BY s.cutoff DESC, s.id DESC LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    `;
    const items = rows.map(({ evaluationAttempt, recordedAt, predictionStatus, reason, ...run }) => ({
      ...run, prediction: evaluationAttempt && recordedAt && predictionStatus && reason
        ? predictionSummary({ evaluationAttempt, recordedAt, status: predictionStatus, reason }) : null,
    }));
    return { counts, items, page, pageSize, totalPages,
      coverage: counts.total ? counts.checked / counts.total : null };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
