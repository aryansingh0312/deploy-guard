import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { readPullRequests, readWorkflowRuns } from "@/lib/github/history";
import { ConflictError } from "@/lib/errors";

type Pull = Awaited<ReturnType<typeof readPullRequests>>[number];
type Run = Awaited<ReturnType<typeof readWorkflowRuns>>[number];

// The caller holds the repository row lock. Unique keys handle inserts and
// database predicates keep older snapshots from replacing newer evidence.
export async function saveHistory(tx: Prisma.TransactionClient, repositoryId: string, pulls: Pull[], runs: Run[]) {
  if (pulls.length) {
    await tx.pullRequest.createMany({ data: pulls.map(row => ({ repositoryId, ...row })), skipDuplicates: true });
    const identities = await tx.pullRequest.findMany({
      where: { repositoryId, number: { in: pulls.map(row => row.number) } },
      select: { number: true, githubId: true },
    });
    const ids = new Map(identities.map(row => [row.number, row.githubId]));
    if (pulls.some(row => ids.get(row.number) !== row.githubId)) {
      throw new ConflictError("Pull request identity changed. Check repository access.");
    }
  }
  for (const row of pulls) {
    const { number, githubId, githubUpdatedAt } = row;
    if (!githubUpdatedAt) continue;
    const newer: Prisma.PullRequestWhereInput[] = [
      { githubUpdatedAt: null }, { githubUpdatedAt: { lt: githubUpdatedAt } },
    ];
    if (row.state === "MERGED") newer.push({ githubUpdatedAt, state: { not: "MERGED" } });
    await tx.pullRequest.updateMany({
      where: {
        repositoryId, number, githubId,
        ...(row.state !== "MERGED" && { state: { not: "MERGED" } }),
        OR: newer,
      },
      data: row,
    });
  }

  if (runs.length) {
    await tx.workflowRun.createMany({ data: runs.map(row => ({ repositoryId, ...row })), skipDuplicates: true });
  }
  for (const row of runs) {
    const { githubRunId, attempt, githubUpdatedAt, startedAt, ...fields } = row;
    if (!githubUpdatedAt) continue;
    // Same-second transitions are possible. Only break ties for forward progress.
    const newer: Prisma.WorkflowRunWhereInput[] = [
      { githubUpdatedAt: null }, { githubUpdatedAt: { lt: githubUpdatedAt } },
    ];
    if (row.status === "COMPLETED") {
      newer.push({ githubUpdatedAt, status: { not: "COMPLETED" } });
      if (row.conclusion) newer.push({ githubUpdatedAt, conclusion: null });
    } else if (row.status === "IN_PROGRESS") {
      newer.push({ githubUpdatedAt, status: "QUEUED" });
    }
    await tx.workflowRun.updateMany({
      where: {
        repositoryId, githubRunId, attempt, OR: newer,
        ...(row.status !== "COMPLETED" && {
          status: { notIn: row.status === "IN_PROGRESS" ? ["COMPLETED"] : ["COMPLETED", "IN_PROGRESS"] },
        }),
        ...(row.conclusion === null && { conclusion: null }),
      },
      data: { ...fields, githubUpdatedAt, ...(startedAt && { startedAt }) },
    });
  }
}
