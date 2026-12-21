
import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { getWorkflowRunStats } from "@/lib/dal/workflow-runs";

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
            runs,
            connected,
            webhook,
        ] = await Promise.all([
            prisma.repository.aggregate({
                where: { workspaceId },
                _count: { _all: true, pullRequestsSyncedAt: true, workflowRunsSyncedAt: true },
                _max: { pullRequestsSyncedAt: true, workflowRunsSyncedAt: true },
            }),

            prisma.pullRequest.count({
                where: {
                    state: "OPEN",
                    repository: { workspaceId },
                },
            }),

            getWorkflowRunStats(workspaceId),
            prisma.repository.count({
                where: { workspaceId, githubInstallation: { status: "ACTIVE" } },
            }),
            prisma.webhookDelivery.findFirst({
                where: {
                    status: "PROCESSED",
                    event: { in: ["pull_request", "workflow_run"] },
                    installation: { workspaceId },
                    repository: { workspaceId },
                },
                orderBy: { updatedAt: "desc" },
                select: { updatedAt: true },
            }),
        ]);

        const repositories = coverage._count._all;
        const prIncomplete = coverage._count.pullRequestsSyncedAt < repositories;
        const ciIncomplete = coverage._count.workflowRunsSyncedAt < repositories;
        return {
            repositories,
            connected,
            prImports: coverage._count.pullRequestsSyncedAt,
            ciImports: coverage._count.workflowRunsSyncedAt,
            lastPrSync: coverage._max.pullRequestsSyncedAt,
            lastCiSync: coverage._max.workflowRunsSyncedAt,
            lastWebhook: webhook?.updatedAt ?? null,
            successful: runs.successful,
            failed: runs.failed,
            withConclusion: runs.withConclusion,
            prIncomplete,
            ciIncomplete,
            openPullRequests: prIncomplete && !openPullRequests ? null : openPullRequests,
            workflowRuns: ciIncomplete && !runs.total ? null : runs.total,
            ciSuccessRate: runs.successRate,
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

        // Prisma stores UTC timestamps without time zones. Group in PostgreSQL
        // so even high-volume workspaces return at most seven rows.
        const days = await prisma.$queryRaw<CIActivityPoint[]>`
            SELECT to_char(COALESCE(w."startedAt", w."createdAt"), 'YYYY-MM-DD') AS date,
                COUNT(*) FILTER (WHERE w.conclusion = 'SUCCESS')::int AS passed,
                COUNT(*) FILTER (WHERE w.conclusion = 'FAILURE')::int AS failed,
                COUNT(*) FILTER (WHERE w.conclusion NOT IN ('SUCCESS', 'FAILURE'))::int AS other
            FROM "WorkflowRun" w
            JOIN "Repository" r ON r.id = w."repositoryId"
            WHERE r."workspaceId" = ${workspaceId}
              AND w.status = 'COMPLETED' AND w.conclusion IS NOT NULL
              AND COALESCE(w."startedAt", w."createdAt") BETWEEN ${startDate}::timestamp AND ${now}::timestamp
            GROUP BY 1
        `;
        for (const day of days) activity.set(day.date, day);

        return Array.from(activity.values());
    }
);
