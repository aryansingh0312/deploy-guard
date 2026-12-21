
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/dashboard/page-header";

import { PullRequestStats } from "@/components/pull-requests/pull-request-stats";
import { PullRequestTable } from "@/components/pull-requests/pull-request-table";
import { PullRequestFilters } from "@/components/pull-requests/pull-request-filters";

import { Pagination } from "@/components/shared/pagination";

import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { getRepositories } from "@/lib/dal/repositories";

import {
    getPullRequests,
    getPullRequestStats,
} from "@/lib/dal/pull-requests";

import {
    getSingleParam,
    parsePage,
    parsePullRequestState,
    type SearchParams,
} from "@/lib/search-params";

import PullRequestsLoading from "./loading";

export const metadata: Metadata = {
    title: "Pull requests",
};

interface PullRequestsPageProps {
    searchParams: Promise<SearchParams>;
}

async function PullRequestsContent({
    searchParams,
}: PullRequestsPageProps) {
    const params = await searchParams;

    const workspace = await getCurrentWorkspace();

    const search =
        getSingleParam(params.q)?.trim().slice(0, 200);

    const state = parsePullRequestState(params.state);

    const repositoryId = getSingleParam(params.repository);

    const page = parsePage(params.page);

    const [stats, repositories, result] =
        await Promise.all([
            getPullRequestStats(workspace.id),

            getRepositories(workspace.id),

            getPullRequests(workspace.id, {
                search,
                state,
                repositoryId,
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
                title="Pull requests"
                description="Monitor code changes across your engineering workspace."
            />

            {repositories.some((repo) => !repo.pullRequestsSyncedAt) && (
                <p className="text-sm text-muted-foreground">
                    Pull request history is incomplete. Only locally recorded pull requests are shown.
                </p>
            )}
            {(stats.total > 0 || repositories.every((repo) => repo.pullRequestsSyncedAt)) && (
                <PullRequestStats stats={stats} />
            )}

            <PullRequestFilters
                key={search ?? ""}
                repositories={repositoryOptions}
            />

            <PullRequestTable
                pullRequests={result.items}
                filtered={Boolean(search || state || repositoryId)}
                total={result.total}
            />

            <Pagination
                page={result.page}
                pageSize={result.pageSize}
                total={result.total}
                totalPages={result.totalPages}
            />
        </div>
    );
}

export default function PullRequestsPage({
    searchParams,
}: PullRequestsPageProps) {
    return (
        <Suspense fallback={<PullRequestsLoading />}>
            <PullRequestsContent
                searchParams={searchParams}
            />
        </Suspense>
    );
}
