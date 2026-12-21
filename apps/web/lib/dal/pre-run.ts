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
  // A terminal result can outlive its delivery and mutable history row.
  if (await tx.workflowEvidence.findUnique({
    where: { repositoryId_githubRunId: { repositoryId, githubRunId } },
    select: { githubRunId: true },
  })) return null;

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
  // The worker takes the same repository lock before inserting either evidence type.
  // A worker waiting on this request cannot fill an earlier observation.
  const scope = { repositoryId, installationId: input.installationId, recordedAt: { lt: cutoff } };
  const files = pull && pull.headSha === headSha ? await tx.pullEvidence.findFirst({
    where: { ...scope, githubId: pull.githubId, number: pull.number, schemaVersion: 1,
      baseSha: pull.baseSha, headSha },
    orderBy: [{ coverage: "asc" }, { recordedAt: "desc" }, { deliveryId: "asc" }],
  }) : null;
  const totals = source && pull && source.receivedAt < cutoff && source.pullFiles !== null &&
    source.pullAdditions !== null && source.pullDeletions !== null ? {
      ...run, visibleAt: source.receivedAt,
      data: {
        status: "partial" as const, reason: "truncated" as const, files: [],
        baseSha: pull.baseSha, headSha: pull.headSha, observedAt: source.receivedAt,
        totalFiles: source.pullFiles, additions: source.pullAdditions, deletions: source.pullDeletions,
      },
    } : null;
  const consistent = !totals || (files && files.additions === totals.data.additions &&
    files.deletions === totals.data.deletions && files.totalFiles === totals.data.totalFiles);
  const categories = files && consistent ? {
    ...run, visibleAt: files.recordedAt,
    data: {
      status: files.coverage === "complete" ? "complete" as const : "partial" as const,
      baseSha: files.baseSha, headSha: files.headSha, observedAt: files.recordedAt,
      totalFiles: files.totalFiles, additions: files.additions, deletions: files.deletions,
      flags: { tests: files.tests, ci: files.ci, config: files.config, dependencies: files.dependencies },
    },
  } : null;
  const change = files && !consistent ? null : categories ?? totals;
  const features = extractFeatures({ target: { ...run, cutoff, revision: pull }, change, history: null });

  // One immutable binary outcome per first run. Aggregate in Postgres to bound memory.
  const counts = await tx.workflowEvidence.groupBy({
    by: ["conclusion"], where: { ...scope, workflowId, githubRunId: { not: githubRunId } },
    _count: { _all: true },
  });
  const priorRuns = counts.reduce((sum, row) => sum + row._count._all, 0);
  const failures = counts.find(row => row.conclusion === "FAILURE")?._count._all ?? 0;
  const { stage, ruleVersion, severity, findings } = assessPreRun(features);
  return {
    repositoryId, githubRunId, workflowId, attempt: 1, trigger, headSha, cutoff, createdAt: cutoff,
    pullNumber: pull?.number, pullBaseSha: pull?.baseSha, pullHeadSha: pull?.headSha,
    requestDelivery: input.deliveryId, evidenceDelivery: categories ? files?.deliveryId : change ? source?.deliveryId : null,
    ...features,
    priorRuns: priorRuns || null, failureRate: priorRuns ? failures / priorRuns : null,
    assessment: { create: { stage, ruleVersion, severity, findings, createdAt: cutoff } },
  } satisfies Prisma.FeatureSnapshotUncheckedCreateInput;
}
