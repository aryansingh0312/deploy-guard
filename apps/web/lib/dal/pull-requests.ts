
import "server-only";

import { cache } from "react";

import { prisma } from "@/lib/prisma";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";

import type { Prisma } from "@/generated/prisma/client";

import type {
    PullRequestFilters,
    PullRequestStats,
    PaginatedPullRequests,
} from "@/types/pull-request";

export async function getPullRequests(
    workspaceId: string,
    filters: PullRequestFilters = {}
): Promise<PaginatedPullRequests> {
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

    const where: Prisma.PullRequestWhereInput = {
        repository: {
            workspaceId,
        },
    };

    if (filters.state) {
        where.state = filters.state;
    }

    if (filters.repositoryId) {
        where.repositoryId = filters.repositoryId;
    }

    if (search) {
        where.OR = [
            {
                title: {
                    contains: search,
                    mode: "insensitive",
                },
            },
            {
                authorLogin: {
                    contains: search,
                    mode: "insensitive",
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

        const numberSearch = search.replace(/^#/, "");

        if (/^\d+$/.test(numberSearch)) {
            const number = Number(numberSearch);

            if (
                Number.isSafeInteger(number) &&
                number > 0 &&
                number <= 2147483647
            ) {
                if (search.startsWith("#")) {
                    where.OR = [{ number }];
                } else {
                    where.OR.push({ number });
                }
            }
        }
    }

    const total = await prisma.pullRequest.count({
        where,
    });

    const totalPages = Math.ceil(total / pageSize);

    const currentPage = Math.min(
        page,
        Math.max(1, totalPages)
    );

    const items = await prisma.pullRequest.findMany({
        where,

        skip: (currentPage - 1) * pageSize,
        take: pageSize,

        orderBy: [
            { openedAt: "desc" },
            { id: "desc" },
        ],

        select: {
            id: true,
            number: true,
            title: true,
            state: true,
            authorLogin: true,

            headBranch: true,
            baseBranch: true,
            headSha: true,

            additions: true,
            deletions: true,
            changedFiles: true,

            openedAt: true,
            updatedAt: true,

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

export const getPullRequestStats = cache(
    async (
        workspaceId: string
    ): Promise<PullRequestStats> => {
        await requireWorkspacePermission(
            workspaceId,
            "repository:read"
        );

        const groups = await prisma.pullRequest.groupBy({
            by: ["state"],

            where: {
                repository: {
                    workspaceId,
                },
            },

            _count: {
                _all: true,
            },
        });

        const stats: PullRequestStats = {
            total: 0,
            open: 0,
            merged: 0,
            closed: 0,
        };

        for (const group of groups) {
            const count = group._count._all;

            stats.total += count;

            switch (group.state) {
                case "OPEN":
                    stats.open = count;
                    break;

                case "MERGED":
                    stats.merged = count;
                    break;

                case "CLOSED":
                    stats.closed = count;
                    break;
            }
        }

        return stats;
    }
);
