
import {
    GitPullRequest,
    GitMerge,
    GitPullRequestClosed,
    Layers,
} from "lucide-react";

import { MetricCard } from "@/components/dashboard/metric-card";

import type { PullRequestStats as PullRequestStatsData } from "@/types/pull-request";

interface PullRequestStatsProps {
    stats: PullRequestStatsData;
}

export function PullRequestStats({
    stats,
}: PullRequestStatsProps) {
    return (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
                title="Total pull requests"
                value={String(stats.total)}
                description="Across connected repositories"
                icon={Layers}
            />

            <MetricCard
                title="Open"
                value={String(stats.open)}
                description="Active code changes"
                icon={GitPullRequest}
                valueClassName="text-emerald-600 dark:text-emerald-400"
            />

            <MetricCard
                title="Merged"
                value={String(stats.merged)}
                description="Successfully integrated"
                icon={GitMerge}
                valueClassName="text-violet-600 dark:text-violet-400"
            />

            <MetricCard
                title="Closed"
                value={String(stats.closed)}
                description="Closed without merging"
                icon={GitPullRequestClosed}
                valueClassName="text-rose-600 dark:text-rose-400"
            />
        </div>
    );
}
