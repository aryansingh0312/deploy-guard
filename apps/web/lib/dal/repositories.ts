
import "server-only";

import { prisma } from "@/lib/prisma";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import type { RepositorySummary } from "@/types/repository";

export async function getRepositories(workspaceId: string, repositoryId?: string): Promise<RepositorySummary[]> {
    await requireWorkspacePermission(
        workspaceId,
        "repository:read"
    );

    const repositories = await prisma.repository.findMany({
        where: {
            workspaceId,
            id: repositoryId,
        },
        orderBy: {
            createdAt: "desc",
        },
        select: {
            id: true,
            name: true,
            fullName: true,
            description: true,
            defaultBranch: true,
            isPrivate: true,
            createdAt: true,
            updatedAt: true,
            githubInstallation: { select: { status: true } },
            pullRequestsSyncedAt: true,
            workflowRunsSyncedAt: true,
            lastSyncFailedAt: true,
            syncJobs: {
                orderBy: [{ createdAt: "desc" }, { id: "desc" }],
                take: 1,
                select: {
                    status: true, createdAt: true, startedAt: true, finishedAt: true,
                    expiresAt: true, retryAt: true, retries: true, pullsRead: true, runsRead: true,
                },
            },
            _count: {
                select: {
                    pullRequests: true,
                    workflowRuns: true,
                },
            },
        },
    });
    const now = new Date();
    return repositories.map(({ syncJobs, ...repository }) => {
        const job = syncJobs[0];
        if (!job) return { ...repository, latestSync: null };
        const { expiresAt, ...summary } = job;
        if (!summary.finishedAt && expiresAt <= now) summary.status = "INTERRUPTED";
        return { ...repository, latestSync: summary };
    });
}

export async function getRepositoryById(
    workspaceId: string,
    repositoryId: string
) {
    await requireWorkspacePermission(
        workspaceId,
        "repository:read"
    );

    return prisma.repository.findFirst({
        where: {
            id: repositoryId,
            workspaceId,
        },
        include: {
            _count: {
                select: {
                    pullRequests: true,
                    workflowRuns: true,
                },
            },
        },
    });
}

export async function getRepositoryCount(workspaceId: string) {
    await requireWorkspacePermission(
        workspaceId,
        "repository:read"
    );

    return prisma.repository.count({
        where: {
            workspaceId,
        },
    });
}
