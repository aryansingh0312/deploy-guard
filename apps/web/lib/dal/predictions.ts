import "server-only";

import { z } from "zod";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";
import { predictionFields, type predictionResult } from "@/lib/services/ml-client";

const identifier = z.string().min(1);
const attemptNumber = z.int().positive().max(2147483647);

// Accept only the server client's result. Never pass a browser-supplied result here.
export async function recordPrediction(
  workspaceId: string,
  snapshotId: string,
  evaluationAttempt: number,
  result: z.input<typeof predictionResult>,
) {
  await requireWorkspacePermission(identifier.parse(workspaceId), "assessment:create");
  identifier.parse(snapshotId);
  attemptNumber.parse(evaluationAttempt);
  const outcome = predictionFields(result);

  // A single scoped insert avoids a race between ownership lookup and write.
  // The composite key makes concurrent retries first-write-wins.
  const inserted = await prisma.$executeRaw`
    INSERT INTO "Prediction" ("snapshotId", "evaluationAttempt", "status", "reason")
    SELECT s.id, ${evaluationAttempt}::integer, ${outcome.status}, ${outcome.reason}
    FROM "FeatureSnapshot" s JOIN "Repository" r ON r.id = s."repositoryId"
    WHERE s.id = ${snapshotId} AND r."workspaceId" = ${workspaceId}
    ON CONFLICT ("snapshotId", "evaluationAttempt") DO NOTHING
  `;
  return { inserted: inserted === 1 };
}

export async function getLatestPrediction(workspaceId: string, snapshotId: string) {
  await requireWorkspacePermission(identifier.parse(workspaceId), "assessment:read");
  return prisma.prediction.findFirst({
    where: { snapshotId: identifier.parse(snapshotId), snapshot: { repository: { workspaceId } } },
    orderBy: { evaluationAttempt: "desc" },
    select: {
      evaluationAttempt: true, status: true, reason: true, recordedAt: true,
      modelVersion: true, threshold: true, probability: true,
      snapshot: { select: { schemaVersion: true, cutoff: true } },
    },
  });
}
