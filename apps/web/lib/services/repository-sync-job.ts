import "server-only";

import { setTimeout as delay } from "node:timers/promises";
import { ConflictError } from "@/lib/errors";
import { GitHubApiError } from "@/lib/github/client";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

// Only the admission transaction holds this lock. No HTTP calls while it is held.
async function reserve(workspaceId: string, repositoryId: string) {
  return prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Repository" WHERE id = ${repositoryId} AND "workspaceId" = ${workspaceId} FOR UPDATE
    `;
    if (!rows.length) throw new ConflictError("Repository unavailable.");
    const now = new Date();
    const scope = { repositoryId, repository: { workspaceId } };
    await tx.repositorySyncJob.updateMany({
      where: { ...scope, status: { in: ["PENDING", "RUNNING"] }, expiresAt: { lte: now } },
      data: { status: "INTERRUPTED", finishedAt: now },
    });
    const blocked = await tx.repositorySyncJob.findFirst({
      where: { ...scope, OR: [{ status: { in: ["PENDING", "RUNNING"] } }, { retryAt: { gt: now } }] },
      select: { retryAt: true },
    });
    if (blocked) throw new ConflictError(blocked.retryAt
      ? "GitHub rate limit reached. Retry after " + blocked.retryAt.toUTCString()
      : "This repository is already syncing.");
    return tx.repositorySyncJob.create({
      data: { repositoryId, expiresAt: new Date(now.getTime() + 10 * 60_000) },
      select: { id: true },
    });
  });
}

export async function withSyncJob<T>(workspaceId: string, repositoryId: string,
  execute: (job: {
    read: (load: () => Promise<unknown>) => Promise<unknown>;
    finish: (tx: Prisma.TransactionClient, pulls: number | null, runs: number | null,
      retryAt: Date | null) => Promise<void>;
  }) => Promise<T>) {
  const { id } = await reserve(workspaceId, repositoryId);
  const scope = { id, repositoryId, repository: { workspaceId } };
  let retries = 0;
  try {
    const startedAt = new Date();
    const claim = await prisma.repositorySyncJob.updateMany({
      where: { ...scope, status: "PENDING", expiresAt: { gt: startedAt } },
      data: { status: "RUNNING", startedAt },
    });
    if (!claim.count) throw new ConflictError("Sync expired. Try again.");
    return await execute({
      async read(load) {
        // Share a retry budget across the whole import, including paginated detail reads.
        for (;;) {
          try {
            return await load();
          } catch (error) {
            if (!(error instanceof GitHubApiError) || !error.transient || retries >= 2) throw error;
            await delay(250 * 2 ** retries++);
          }
        }
      },
      async finish(tx, pullsRead, runsRead, retryAt) {
        const finishedAt = new Date();
        const status = pullsRead !== null && runsRead !== null ? "SUCCEEDED" :
          pullsRead === null && runsRead === null ? "FAILED" : "PARTIAL";
        const result = await tx.repositorySyncJob.updateMany({
          where: { ...scope, status: "RUNNING", expiresAt: { gt: finishedAt } },
          data: { status, finishedAt, retries, pullsRead, runsRead, retryAt },
        });
        if (!result.count) throw new ConflictError("Sync expired. Try again.");
      },
    });
  } catch (error) {
    // If the history transaction rolled back, record failure separately.
    await prisma.repositorySyncJob.updateMany({
      where: { ...scope, status: { in: ["PENDING", "RUNNING"] } },
      data: { status: "FAILED", retries, finishedAt: new Date() },
    });
    throw error;
  }
}
