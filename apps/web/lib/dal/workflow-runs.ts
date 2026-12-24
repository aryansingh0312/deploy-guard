
import "server-only";

import { cache } from "react";

import { prisma } from "@/lib/prisma";

import {
    requireWorkspacePermission,
} from "@/lib/dal/workspaces";

import type {
    Prisma,
} from "@/generated/prisma/client";

import type {
    WorkflowRunFilters,
    WorkflowRunStats,
    PaginatedWorkflowRuns,
} from "@/types/workflow-run";

export async function getWorkflowRuns(
    workspaceId: string,
    filters: WorkflowRunFilters = {}
): Promise<PaginatedWorkflowRuns> {
    await requireWorkspacePermission(
        workspaceId,
        "repository:read"
    );

    const search = filters.search?.trim().slice(0, 200);

    const page = Number.isSafeInteger(filters.page)
        ? Math.max(1, filters.page!)
        : 1;

    const pageSize = Number.isSafeInteger(filters.pageSize)
        ? Math.min(100, Math.max(1, filters.pageSize!))
        : 10;

    const where: Prisma.WorkflowRunWhereInput = {
        repository: {
            workspaceId,
        },
    };

    // An invalid exact filter must never broaden an evidence link to other attempts.
    if (filters.githubRunId) {
        where.githubRunId = /^[1-9]\d{0,19}$/.test(filters.githubRunId)
            ? filters.githubRunId : { in: [] };
    }
    if (filters.attempt) {
        const number = Number(filters.attempt);
        where.attempt = /^[1-9]\d{0,9}$/.test(filters.attempt) && number <= 2147483647
            ? number : { in: [] };
    }

    if (filters.status) {
        where.status = filters.status;
    }

    if (filters.conclusion) {
        where.conclusion = filters.conclusion;
    }

    if (filters.repositoryId) {
        where.repositoryId = filters.repositoryId;
    }

    if (search) {
        where.OR = [
            {
                workflowName: {
                    contains: search,
                    mode: "insensitive",
                },
            },
            {
                branch: {
                    contains: search,
                    mode: "insensitive",
                },
            },
            {
                headSha: {
                    startsWith: search,
                    mode: "insensitive",
                },
            },
            {
                githubRunId: {
                    equals: search,
                },
            },
            {
                repository: {
                    name: {
                        contains: search,
                        mode: "insensitive",
                    },
                },
            },
        ];
    }

    const total = await prisma.workflowRun.count({
        where,
    });

    const totalPages = Math.ceil(total / pageSize);

    const currentPage = Math.min(
        page,
        Math.max(1, totalPages)
    );

    const items = await prisma.workflowRun.findMany({
        where,

        skip: (currentPage - 1) * pageSize,
        take: pageSize,

        orderBy: [
            { createdAt: "desc" },
            { id: "desc" },
        ],

        select: {
            id: true,
            githubRunId: true,
            attempt: true,

            workflowName: true,
            status: true,
            conclusion: true,

            headSha: true,
            branch: true,

            startedAt: true,
            completedAt: true,
            createdAt: true,

            repository: {
                select: {
                    id: true,
                    name: true,
                    fullName: true,
                },
            },
        },
    });

    return {
        items,
        total,
        page: currentPage,
        pageSize,
        totalPages,
    };
}

export const getWorkflowRunStats = cache(
    async (
        workspaceId: string
    ): Promise<WorkflowRunStats> => {
        await requireWorkspacePermission(
            workspaceId,
            "repository:read"
        );

        const [groups, durationRows] = await Promise.all([
            prisma.workflowRun.groupBy({
                by: ["status", "conclusion"],

                where: {
                    repository: {
                        workspaceId,
                    },
                },

                _count: {
                    _all: true,
                },
            }),

            prisma.$queryRaw<
                { averageDurationMs: number | null }[]
            >`
                SELECT
                    AVG(
                        EXTRACT(
                            EPOCH FROM (
                                w."completedAt" - w."startedAt"
                            )
                        ) * 1000
                    )::double precision
                    AS "averageDurationMs"
                FROM "WorkflowRun" w
                INNER JOIN "Repository" r
                    ON w."repositoryId" = r."id"
                WHERE r."workspaceId" = ${workspaceId}
                    AND w."status" = 'COMPLETED'
                    AND w."startedAt" IS NOT NULL
                    AND w."completedAt" IS NOT NULL
                    AND w."completedAt" >= w."startedAt"
            `,
        ]);

        const stats: WorkflowRunStats = {
            total: 0,
            successful: 0,
            failed: 0,
            inProgress: 0,
            queued: 0,
            completed: 0,
            withConclusion: 0,
            successRate: null,
            averageDurationMs:
                durationRows[0]?.averageDurationMs ?? null,
        };

        for (const group of groups) {
            const count = group._count._all;

            stats.total += count;

            if (group.status === "QUEUED") {
                stats.queued += count;
            }

            if (group.status === "IN_PROGRESS") {
                stats.inProgress += count;
            }

            if (group.status === "COMPLETED") {
                stats.completed += count;

                if (group.conclusion !== null) {
                    stats.withConclusion += count;
                }

                if (group.conclusion === "SUCCESS") {
                    stats.successful += count;
                }

                if (group.conclusion === "FAILURE") {
                    stats.failed += count;
                }
            }
        }

        stats.successRate =
            stats.withConclusion > 0
                ? Number(
                      (
                          (stats.successful /
                              stats.withConclusion) *
                          100
                      ).toFixed(1)
                  )
                : null;

        return stats;
    }
);
