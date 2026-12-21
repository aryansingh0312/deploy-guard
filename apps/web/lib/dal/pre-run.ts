import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { RepositoryDelivery } from "@/lib/github/webhook";
import { extractFeatures } from "@/lib/ci/features";
import { assessPreRun } from "@/lib/ci/rules";

type Repository = { id: string; workspaceId: string };

// Called under the repository lock. Read committed evidence before accepting the
// request. Never fetch live PR data or consult the target workflow's conclusion.
export async function prepareObservation(tx: Prisma.TransactionClient, repo: Repository, input: RepositoryDelivery) {
  const context = input.observation;
  if (!context) return null;
  const { pull, workflowId, headSha, trigger } = context;
  const repositoryId = repo.id;
  const githubRunId = input.resourceId;
  // Even after receipt cleanup, the run key remains claimed.
  const existing = await tx.featureSnapshot.findUnique({
    where: { repositoryId_githubRunId_attempt: { repositoryId, githubRunId, attempt: 1 } },
    select: { id: true },
  });
  if (existing) return null;
  const previous = await tx.webhookDelivery.findFirst({
    where: { repositoryId, event: "workflow_run", resourceId: githubRunId },
    select: { deliveryId: true },
  });
  if (previous) return null;
  const started = await tx.workflowRun.findFirst({
    where: { repositoryId, githubRunId, OR: [
      { attempt: { gt: 1 } }, { status: { not: "QUEUED" } }, { startedAt: { not: null } },
      { completedAt: { not: null } }, { conclusion: { not: null } }, { headSha: { not: headSha } },
    ] },
    select: { id: true },
  });
  if (started) return null;

  const source = pull && pull.headSha === headSha ? await tx.webhookDelivery.findFirst({
    where: { repositoryId, installationId: input.installationId, event: "pull_request",
      resourceId: pull.githubId, pullNumber: pull.number, pullBaseSha: pull.baseSha, pullHeadSha: pull.headSha },
    orderBy: [{ receivedAt: "desc" }, { deliveryId: "asc" }],
    select: { deliveryId: true, receivedAt: true, pullFiles: true, pullAdditions: true, pullDeletions: true },
  }) : null;

  // Use the database clock after reading the committed source. PostgreSQL now()
  // would backdate the cutoff to transaction start, before the lock was acquired.
  const [time] = await tx.$queryRaw<{ cutoff: Date }[]>`SELECT date_trunc('milliseconds', clock_timestamp()) AS cutoff`;
  const cutoff = time.cutoff;
  const run = { workspaceId: repo.workspaceId, repositoryId, githubRunId, workflowId };
  const change = source && pull && source.receivedAt < cutoff && source.pullFiles !== null &&
    source.pullAdditions !== null && source.pullDeletions !== null ? {
      ...run, visibleAt: source.receivedAt,
      data: {
        status: "partial" as const, reason: "truncated" as const, files: [],
        baseSha: pull.baseSha, headSha: pull.headSha, observedAt: source.receivedAt,
        totalFiles: source.pullFiles, additions: source.pullAdditions, deletions: source.pullDeletions,
      },
    } : null;
  const features = extractFeatures({ target: { ...run, cutoff, revision: pull }, change, history: null });
  const { stage, ruleVersion, severity, findings } = assessPreRun(features);
  return {
    repositoryId, githubRunId, workflowId, attempt: 1, trigger, headSha, cutoff, createdAt: cutoff,
    pullNumber: pull?.number, pullBaseSha: pull?.baseSha, pullHeadSha: pull?.headSha,
    requestDelivery: input.deliveryId, evidenceDelivery: change ? source?.deliveryId : null,
    ...features,
    assessment: { create: { stage, ruleVersion, severity, findings, createdAt: cutoff } },
  } satisfies Prisma.FeatureSnapshotUncheckedCreateInput;
}
