import "server-only";

import { z } from "zod";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { ConflictError, ForbiddenError, ValidationError } from "@/lib/errors";
import { getRepositoryReader, GitHubApiError } from "@/lib/github/client";
import { readPullRequests, readWorkflowRuns } from "@/lib/github/history";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { saveHistory } from "@/lib/dal/save-history";
import { withSyncJob } from "./repository-sync-job";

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
