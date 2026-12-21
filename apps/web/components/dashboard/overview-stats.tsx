
import {
    GitBranch,
    GitPullRequest,
    Workflow,
    Activity,
} from "lucide-react";

import { MetricCard } from "./metric-card";
import type { DashboardStats } from "@/types/dashboard";

interface OverviewStatsProps {
    stats: DashboardStats;
}

export function OverviewStats({
    stats,
}: OverviewStatsProps) {
    return (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
                title="Saved repositories"
                value={String(stats.repositories)}
                description={`${stats.connected} connected to GitHub`}
                icon={GitBranch}
            />

            <MetricCard
                title="Open pull requests"
                value={stats.openPullRequests ?? "—"}
                description={stats.prIncomplete ? "Partial history" : "From recorded pull requests"}
                icon={GitPullRequest}
            />

            <MetricCard
                title="CI attempts"
                value={stats.workflowRuns ?? "—"}
                description={stats.workflowRuns === null ? "History incomplete" :
                    `${stats.failed} failed${stats.ciIncomplete ? " · Partial history" : " · All recorded attempts"}`}
                icon={Workflow}
            />

            <MetricCard
                title="CI success rate"
                value={
                    stats.ciSuccessRate === null
                        ? "—"
                        : `${stats.ciSuccessRate}%`
                }
                description={
                    stats.ciSuccessRate === null
                        ? "No completed outcomes recorded"
                        : `${stats.successful} of ${stats.withConclusion} recorded outcomes passed`
                }
                icon={Activity}
            />
        </div>
    );
}
