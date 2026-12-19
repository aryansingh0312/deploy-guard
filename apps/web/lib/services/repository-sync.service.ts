import "server-only";

import { z } from "zod";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { ConflictError, ForbiddenError, ValidationError } from "@/lib/errors";
import { getRepositoryReader, GitHubApiError } from "@/lib/github/client";
import { readPullRequests, readWorkflowRuns } from "@/lib/github/history";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { withSyncJob } from "./repository-sync-job";

type Pull = Awaited<ReturnType<typeof readPullRequests>>[number];
type Run = Awaited<ReturnType<typeof readWorkflowRuns>>[number];

// The caller holds the repository row lock. Unique keys handle inserts and
// database predicates keep older snapshots from replacing newer evidence.
async function saveHistory(tx: Prisma.TransactionClient, repositoryId: string, pulls: Pull[], runs: Run[]) {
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

async function attempt<T>(load: () => Promise<T>) {
  try {
    return { data: await load(), retryAt: null };
  } catch (error) {
    const seconds = error instanceof GitHubApiError ? error.retryAfterSeconds : undefined;
    return { data: null, retryAt: seconds ? new Date(Date.now() + seconds * 1000) : null };
  }
}

export async function syncRepository(workspaceId: string, input: unknown) {
  const parsed = z.string().min(1).max(128).safeParse(input);
  if (!parsed.success) throw new ValidationError("Choose a connected repository.");
  const member = await requireWorkspacePermission(workspaceId, "repository:connect");
  const repositoryId = parsed.data;
  const repo = await prisma.repository.findFirst({
    where: { id: repositoryId, workspaceId, githubInstallation: { status: "ACTIVE", accountType: "USER" } },
    select: { githubId: true, updatedAt: true, githubInstallation: { select: { id: true, accountId: true } } },
  });
  const binding = repo?.githubInstallation;
  if (!repo || !binding) throw new ForbiddenError("Repository connection unavailable.");

  return withSyncJob(workspaceId, repositoryId, async job => {
    // Never hold a database connection while waiting for GitHub.
    const source = await attempt(() => getRepositoryReader(workspaceId, binding.id, repo.githubId, binding.accountId, job.read));
    const reader = source.data;
    const pulls = reader && await attempt(() => readPullRequests(reader.read));
    const runs = reader && !pulls?.retryAt ? await attempt(() => readWorkflowRuns(reader.read)) : null;
    const retryAt = source.retryAt ?? pulls?.retryAt ?? runs?.retryAt ?? null;
    const complete = !!(pulls?.data && runs?.data);
    await prisma.$transaction(async tx => {
      const current = await tx.membership.findFirst({
        where: { id: member.id, workspaceId, userId: member.userId }, select: { role: true },
      });
      if (!current || !hasPermission(current.role, "repository:connect")) throw new ForbiddenError();

      // Claim this version before writing children. A concurrent sync invalidates stale results.
      const now = new Date();
      const updated = await tx.repository.updateMany({
        where: {
          id: repositoryId, workspaceId, githubId: repo.githubId, updatedAt: repo.updatedAt,
          githubInstallation: { id: binding.id, status: "ACTIVE", accountId: binding.accountId, accountType: "USER" },
        },
        data: {
          ...reader?.metadata,
          ...(pulls?.data && { pullRequestsSyncedAt: now }),
          ...(runs?.data && { workflowRunsSyncedAt: now }),
          lastSyncFailedAt: complete ? null : now,
        },
      });
      if (!updated.count) throw new ConflictError("Repository changed. Refresh and try again.");

      await saveHistory(tx, repositoryId, pulls?.data ?? [], runs?.data ?? []);
      await job.finish(tx, pulls?.data?.length ?? null, runs?.data?.length ?? null, retryAt);
    });

    if (complete) return { status: "success", message: "Recent GitHub history synced." } as const;
    const reason = retryAt ? "GitHub rate limit reached. Retry after " + retryAt.toUTCString() :
      "Check GitHub access and try again.";
    const result = pulls?.data ? "Pull requests saved. CI sync failed." :
      runs?.data ? "CI runs saved. Pull request sync failed." : "Sync failed.";
    return { status: "error", message: result + " " + reason } as const;
  });
}
