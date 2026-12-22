import "server-only";

import { setTimeout as delay } from "node:timers/promises";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { predictionFields, requestPrediction } from "./ml-client";

type VerifiedRequest = {
  workspaceId: string; repositoryId: string; installationId: string; bindingId: string;
  deliveryId: string; githubRunId: string; githubId: string;
  workflowId: string; headSha: string; trigger: string;
};

type Input = {
  id: string; attempt: number; schemaVersion: number; cutoff: Date; trigger: string;
};

// The worker has no browser session. Its authority comes from the processed
// delivery, verified GitHub response and currently active workspace binding.
function eligible(job: VerifiedRequest) {
  return Prisma.sql`
    FROM "FeatureSnapshot" s
    JOIN "Repository" r ON r.id = s."repositoryId"
    JOIN "GitHubInstallation" i ON i.id = r."githubInstallationId" AND i."workspaceId" = r."workspaceId"
    JOIN "WebhookDelivery" d ON d."deliveryId" = s."requestDelivery"
      AND d."repositoryId" = r.id AND d."installationId" = i."installationId"
    JOIN "WorkflowRun" w ON w."repositoryId" = r.id AND w."githubRunId" = s."githubRunId"
      AND w.attempt = s.attempt AND w."headSha" = s."headSha"
    WHERE r.id = ${job.repositoryId} AND r."workspaceId" = ${job.workspaceId}
      AND r."githubId" = ${job.githubId} AND i.id = ${job.bindingId}
      AND i.status = 'ACTIVE' AND i."installationId" = ${job.installationId}
      AND d."deliveryId" = ${job.deliveryId}::uuid AND d.status = 'PROCESSED'
      AND d.event = 'workflow_run' AND d.action = 'requested' AND d."runAttempt" = 1
      AND d."resourceId" = s."githubRunId" AND s."githubRunId" = ${job.githubRunId}
      AND s."workflowId" = ${job.workflowId} AND s."headSha" = ${job.headSha}
      AND s.trigger = ${job.trigger} AND s.attempt = 1
      AND w.status = 'QUEUED' AND w."startedAt" IS NULL
      AND w."completedAt" IS NULL AND w.conclusion IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM "WebhookDelivery" later
        WHERE later."repositoryId" = r.id AND later.event = 'workflow_run'
          AND later."resourceId" = s."githubRunId"
          AND (later.action <> 'requested' OR later."runAttempt" > 1)
      )
      AND NOT EXISTS (
        SELECT 1 FROM "WorkflowRun" rerun WHERE rerun."repositoryId" = r.id
          AND rerun."githubRunId" = s."githubRunId" AND rerun.attempt > 1
      )
  `;
}

// Only the winner of the original delivery lease calls this after commit.
// No transaction or repository lock spans network I/O or the retry delay.
export async function evaluateRequestedRun(job: VerifiedRequest) {
  const scope = eligible(job);
  for (const number of [1, 2]) {
    const [snapshot] = await prisma.$queryRaw<Input[]>`
      SELECT s.id, s.attempt, s."schemaVersion", s.cutoff, s.trigger
      ${scope}
      AND NOT EXISTS (SELECT 1 FROM "Prediction" p WHERE p."snapshotId" = s.id
        AND p."evaluationAttempt" >= ${number})
    `;
    if (!snapshot) return;

    const result = await requestPrediction(snapshot);
    const fields = predictionFields(result);
    const inserted = await prisma.$executeRaw`
      INSERT INTO "Prediction" ("snapshotId", "evaluationAttempt", status, reason)
      SELECT s.id, ${number}::integer, ${fields.status}, ${fields.reason}
      ${scope} AND s.id = ${snapshot.id}
      ON CONFLICT ("snapshotId", "evaluationAttempt") DO NOTHING
    `;
    if (!inserted || number === 2 || result.ok) return;
    if (!result.retryable && result.reason !== "timeout" && result.reason !== "unreachable") return;
    await delay(250);
  }
}
