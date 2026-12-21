import "server-only";

import { prisma } from "@/lib/prisma";
import { prepareObservation } from "./pre-run";
import { markShadowReady, smokeRepository } from "./shadow";
import type { RepositoryDelivery, VerifiedDelivery } from "@/lib/github/webhook";
import type { Prisma } from "@/generated/prisma/client";

async function newerHistory(tx: Prisma.TransactionClient, repositoryId: string, input: RepositoryDelivery) {
  if (!input.githubUpdatedAt) return false;
  const githubUpdatedAt = { gt: input.githubUpdatedAt };
  if (input.pullNumber !== null) {
    return !!await tx.pullRequest.findFirst({
      where: { repositoryId, number: input.pullNumber, githubId: input.resourceId, githubUpdatedAt },
      select: { id: true },
    });
  }
  if (input.runAttempt === null) throw new Error("Missing workflow attempt.");
  return !!await tx.workflowRun.findFirst({
    where: { repositoryId, githubRunId: input.resourceId, attempt: input.runAttempt, githubUpdatedAt },
    select: { id: true },
  });
}

export async function registerWebhookDelivery(input: VerifiedDelivery) {
  const result = await prisma.$transaction(async tx => {
    if (input.repositoryId === undefined) {
      const { installationId, ownerId, event, action, deliveryId, bodyDigest } = input;
      // Only an existing personal binding can be refreshed by an event.
      const [binding] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "GitHubInstallation" WHERE "installationId" = ${installationId}
          AND "accountId" = ${ownerId} AND "accountType" = 'USER' AND status <> 'REVOKED' FOR SHARE
      `;
      if (!binding) return "forbidden";
      const receipt = { installationId, event, action, deliveryId, bodyDigest, resourceId: installationId };
      const inserted = await tx.webhookDelivery.createMany({ data: [receipt], skipDuplicates: true });
      if (inserted.count) return "registered";
      const match = await tx.webhookDelivery.findUnique({ where: receipt, select: { deliveryId: true } });
      return match ? "duplicate" : "conflict";
    }
    // Resolve the local repository from the signed identifiers. Serialize decisions
    // for this repository and prevent a concurrent unlink or installation revocation.
    const [repo] = await tx.$queryRaw<{ id: string; workspaceId: string; smoke: boolean }[]>`
      SELECT r.id, r."workspaceId", (lower(r."fullName") = ${smokeRepository} AND NOT r."isPrivate") AS smoke
      FROM "Repository" r
      JOIN "GitHubInstallation" i ON i.id = r."githubInstallationId" AND i."workspaceId" = r."workspaceId"
      WHERE i."installationId" = ${input.installationId} AND i."accountId" = ${input.ownerId}
        AND i."accountType" = 'USER' AND i.status = 'ACTIVE' AND r."githubId" = ${input.repositoryId}
      FOR UPDATE OF r FOR SHARE OF i
    `;
    if (!repo) return "forbidden";

    const { event, action, resourceId, pullNumber, runAttempt, installationId, deliveryId,
      githubUpdatedAt, bodyDigest } = input;
    const resource = { repositoryId: repo.id, installationId, event, resourceId, pullNumber, runAttempt };
    const snapshot = await prepareObservation(tx, repo, input);
    const inserted = await tx.webhookDelivery.createMany({
      data: [{ ...resource, deliveryId, action, githubUpdatedAt, bodyDigest,
        ...input.totals, receivedAt: snapshot?.cutoff }],
      skipDuplicates: true,
    });
    if (!inserted.count) {
      // Redelivery cannot reset an existing job, even after processing or failure.
      const match = await tx.webhookDelivery.findUnique({
        where: { deliveryId, ...resource, bodyDigest }, select: { deliveryId: true },
      });
      return match ? "duplicate" : "conflict";
    }

    // Equal or missing timestamps cannot establish order. K6 must refresh current
    // provider state and apply the same version guards as manual synchronization.
    if (githubUpdatedAt) {
      const newer = await tx.webhookDelivery.findFirst({
        where: { ...resource, githubUpdatedAt: { gt: githubUpdatedAt },
          status: { in: ["PENDING", "PROCESSING", "PROCESSED"] } },
        select: { deliveryId: true },
      });
      if (newer || await newerHistory(tx, repo.id, input)) {
        await tx.webhookDelivery.updateMany({
          where: { ...resource, deliveryId }, data: { status: "STALE" },
        });
        return "registered";
      } else {
        await tx.webhookDelivery.updateMany({
          where: { ...resource, status: "PENDING", githubUpdatedAt: { lt: githubUpdatedAt } },
          data: { status: "STALE" },
        });
      }
    }
    // Keep stale receipts for auditing, but only seal eligible observations.
    if (snapshot) {
      const saved = await tx.featureSnapshot.create({ data: snapshot, select: { id: true } });
      if (repo.smoke) return { snapshotId: saved.id, repositoryId: repo.id, workspaceId: repo.workspaceId, installationId };
    }
    return "registered";
  });
  if (typeof result === "string") return result;
  // The separate statement can only see a durable, committed assessment.
  await markShadowReady(result).catch(() => console.warn("Shadow readiness unavailable."));
  return "registered";
}
