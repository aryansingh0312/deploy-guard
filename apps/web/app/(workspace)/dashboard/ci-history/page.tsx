
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/dashboard/page-header";
import { CIActivityChart } from "@/components/dashboard/ci-activity-chart";

import { WorkflowStats } from "@/components/ci-history/workflow-stats";
import { WorkflowTable } from "@/components/ci-history/workflow-table";
import { WorkflowFilters } from "@/components/ci-history/workflow-filters";

import { Pagination } from "@/components/shared/pagination";

import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { getRepositories } from "@/lib/dal/repositories";
import { getCIActivity } from "@/lib/dal/dashboard";

import {
    getWorkflowRuns,
    getWorkflowRunStats,
} from "@/lib/dal/workflow-runs";

import {
    getSingleParam,
    parsePage,
    parseWorkflowStatus,
    parseWorkflowConclusion,
    type SearchParams,
} from "@/lib/search-params";

import CIHistoryLoading from "./loading";

export const metadata: Metadata = {
    title: "CI History",
};

interface CIHistoryPageProps {
    searchParams: Promise<SearchParams>;
}

async function CIHistoryContent({
    searchParams,
}: CIHistoryPageProps) {
    const params = await searchParams;

    const workspace = await getCurrentWorkspace();

    const search =
        getSingleParam(params.q)?.trim().slice(0, 200) ||
        undefined;

    const status = parseWorkflowStatus(params.status);

    const conclusion = parseWorkflowConclusion(
        params.conclusion
    );

    const repositoryId =
        getSingleParam(params.repository) || undefined;

    const page = parsePage(params.page);
    const githubRunId = getSingleParam(params.run) || undefined;
    const attempt = getSingleParam(params.attempt) || undefined;
    const filters = { search, status, conclusion, repositoryId, githubRunId, attempt };

    const [stats, repositories, activity, result] =
        await Promise.all([
            getWorkflowRunStats(workspace.id),

            getRepositories(workspace.id),

            getCIActivity(workspace.id),

            getWorkflowRuns(workspace.id, {
                ...filters,
                page,
                pageSize: 10,
            }),
        ]);

    const repositoryOptions = repositories.map(
        (repository) => ({
            id: repository.id,
            name: repository.fullName,
        })
    );

    return (
        <div className="space-y-6">
            <PageHeader
                title="CI History"
                description="Monitor workflow executions and pipeline performance across your engineering workspace."
            />

            {repositories.some((repo) => !repo.workflowRunsSyncedAt) && (
                <p className="text-sm text-muted-foreground">
                    CI history is incomplete. Only locally recorded workflow runs are shown.
                </p>
            )}
            {(stats.total > 0 || repositories.every((repo) => repo.workflowRunsSyncedAt)) && (
                <>
                    <WorkflowStats stats={stats} />
                    <CIActivityChart data={activity} />
                </>
            )}

            <WorkflowFilters
                key={JSON.stringify(filters)}
                repositories={repositoryOptions}
                filters={filters}
            />

            <WorkflowTable runs={result.items} filtered={Object.values(filters).some(Boolean)}
                total={result.total} />

            <Pagination
                page={result.page}
                pageSize={result.pageSize}
                total={result.total}
                totalPages={result.totalPages}
            />
        </div>
    );
}

export default function CIHistoryPage({
    searchParams,
}: CIHistoryPageProps) {
    return (
        <Suspense fallback={<CIHistoryLoading />}>
            <CIHistoryContent
                searchParams={searchParams}
            />
        </Suspense>
    );
}
