
import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";

import type {
    DashboardStats,
    CIActivityPoint,
} from "@/types/dashboard";

export const getDashboardStats = cache(
    async (workspaceId: string): Promise<DashboardStats> => {
        await requireWorkspacePermission(
            workspaceId,
            "repository:read"
        );

        const [
            coverage,
            openPullRequests,
            workflowRuns,
            completedRuns,
            successfulRuns,
        ] = await Promise.all([
            prisma.repository.aggregate({
                where: { workspaceId },
                _count: { _all: true, pullRequestsSyncedAt: true, workflowRunsSyncedAt: true },
            }),

            prisma.pullRequest.count({
                where: {
                    state: "OPEN",
                    repository: { workspaceId },
                },
            }),

            prisma.workflowRun.count({
                where: {
                    repository: { workspaceId },
                },
            }),

            prisma.workflowRun.count({
                where: {
                    status: "COMPLETED",
                    conclusion: { not: null },
                    repository: { workspaceId },
                },
            }),

            prisma.workflowRun.count({
                where: {
                    status: "COMPLETED",
                    conclusion: "SUCCESS",
                    repository: { workspaceId },
                },
            }),
        ]);

        const ciSuccessRate =
            completedRuns > 0
                ? Number(
                    (
                        (successfulRuns / completedRuns) *
                        100
                    ).toFixed(1)
                )
                : null;

        const repositories = coverage._count._all;
        const prIncomplete = coverage._count.pullRequestsSyncedAt < repositories;
        const ciIncomplete = coverage._count.workflowRunsSyncedAt < repositories;
        return {
            repositories,
            prIncomplete,
            ciIncomplete,
            openPullRequests: prIncomplete && !openPullRequests ? null : openPullRequests,
            workflowRuns: ciIncomplete && !workflowRuns ? null : workflowRuns,
            ciSuccessRate,
        };
    }
);


export const getCIActivity = cache(
    async (workspaceId: string): Promise<CIActivityPoint[]> => {
        await requireWorkspacePermission(
            workspaceId,
            "repository:read"
        );

        const now = new Date();

        const startDate = new Date(now);
        startDate.setUTCHours(0, 0, 0, 0);
        startDate.setUTCDate(startDate.getUTCDate() - 6);

        const activity = new Map<string, CIActivityPoint>();

        for (let i = 0; i < 7; i++) {
            const date = new Date(startDate);

            date.setUTCDate(date.getUTCDate() + i);

            const key = date.toISOString().slice(0, 10);

            activity.set(key, {
                date: key,
                passed: 0,
                failed: 0,
                other: 0,
            });
        }

        const runs = await prisma.workflowRun.findMany({
            where: {
                repository: { workspaceId },
                status: "COMPLETED",
                conclusion: { not: null },
                completedAt: {
                    gte: startDate,
                    lte: now,
                },
            },
            select: {
                completedAt: true,
                conclusion: true,
            },
        });

        for (const run of runs) {
            if (!run.completedAt) continue;

            const key = run.completedAt
                .toISOString()
                .slice(0, 10);

            const day = activity.get(key);

            if (!day) continue;

            if (run.conclusion === "SUCCESS") {
                day.passed++;
            } else if (run.conclusion === "FAILURE") {
                day.failed++;
            } else {
                day.other++;
            }
        }

        return Array.from(activity.values());
    }
);
