import "server-only";

import { z } from "zod";
import { WorkflowConclusion } from "@/generated/prisma/enums";
import { measureTiming } from "@/lib/ci/timing";
import { prisma } from "@/lib/prisma";

export const smokeRepository = "aryansingh0312/deploy-guard";
export const shadowVersion = 1;

type Scope = { repositoryId: string; workspaceId: string; installationId: string };

// Only called for a newly committed assessment. Never recreate a missed marker on replay.
export async function markShadowReady(scope: Scope & { snapshotId: string }) {
  await prisma.$executeRaw`
    INSERT INTO "ShadowDecision" ("snapshotId", version)
    SELECT a."snapshotId", ${shadowVersion}::integer
    FROM "RiskAssessment" a
    JOIN "FeatureSnapshot" s ON s.id = a."snapshotId"
    JOIN "Repository" r ON r.id = s."repositoryId"
    JOIN "GitHubInstallation" i ON i.id = r."githubInstallationId" AND i."workspaceId" = r."workspaceId"
    WHERE s.id = ${scope.snapshotId} AND s.attempt = 1 AND s."schemaVersion" = 1
      AND a.stage = 'PRE_RUN' AND a."ruleVersion" = 1 AND s.cutoff <= clock_timestamp()
      AND r.id = ${scope.repositoryId} AND r."workspaceId" = ${scope.workspaceId}
      AND lower(r."fullName") = ${smokeRepository} AND NOT r."isPrivate"
      AND i."installationId" = ${scope.installationId} AND i.status = 'ACTIVE'
    ON CONFLICT DO NOTHING
  `;
}

export async function recordShadowOutcome(scope: Scope & { githubRunId: string; githubId: string },
  attempt: unknown, read: (path: string) => Promise<unknown>) {
  if (!/^[1-9]\d*$/.test(scope.githubRunId)) return;
  const snapshot = await prisma.featureSnapshot.findFirst({
    where: {
      repositoryId: scope.repositoryId, githubRunId: scope.githubRunId, attempt: 1,
      repository: { workspaceId: scope.workspaceId, githubId: scope.githubId, isPrivate: false,
        fullName: { equals: smokeRepository, mode: "insensitive" },
        githubInstallation: { installationId: scope.installationId, status: "ACTIVE" } },
      assessment: { shadow: { version: shadowVersion, outcome: null } },
    },
    select: { id: true, githubRunId: true, workflowId: true, headSha: true, trigger: true, cutoff: true },
  });
  if (!snapshot) return;
  const result = z.object({ conclusion: z.string().min(1) }).safeParse(attempt);
  if (!result.success) return;
  const conclusion = z.enum(WorkflowConclusion).catch("OTHER").parse(result.data.conclusion.toUpperCase());
  const jobs = await read("/actions/runs/" + snapshot.githubRunId + "/attempts/1/jobs?per_page=100");
  const timing = measureTiming({ ...snapshot, githubId: scope.githubId, prReceipt: null }, attempt, jobs);
  if (!timing) return;
  const firstJobAt = new Date(snapshot.cutoff.getTime() + timing.requestToJobMs);

  // Recheck the binding after network I/O. Duplicate completion events cannot rewrite the outcome.
  await prisma.$executeRaw`
    INSERT INTO "ShadowOutcome" ("snapshotId", "firstJobAt", conclusion)
    SELECT d."snapshotId", ${firstJobAt}, ${conclusion}::"WorkflowConclusion"
    FROM "ShadowDecision" d
    JOIN "FeatureSnapshot" s ON s.id = d."snapshotId"
    JOIN "Repository" r ON r.id = s."repositoryId"
    JOIN "GitHubInstallation" i ON i.id = r."githubInstallationId" AND i."workspaceId" = r."workspaceId"
    WHERE d."snapshotId" = ${snapshot.id} AND d.version = ${shadowVersion}
      AND r.id = ${scope.repositoryId} AND r."workspaceId" = ${scope.workspaceId}
      AND lower(r."fullName") = ${smokeRepository} AND NOT r."isPrivate" AND r."githubId" = ${scope.githubId}
      AND i."installationId" = ${scope.installationId} AND i.status = 'ACTIVE'
    ON CONFLICT DO NOTHING
  `;
}
