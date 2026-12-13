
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
                title="Repositories"
                value={String(stats.repositories)}
                description="Connected repositories"
                icon={GitBranch}
            />

            <MetricCard
                title="Open pull requests"
                value={String(stats.openPullRequests)}
                description="Awaiting review or merge"
                icon={GitPullRequest}
            />

            <MetricCard
                title="CI workflow runs"
                value={String(stats.workflowRuns)}
                description="Recorded workflow attempts"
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
                        ? "No completed runs yet"
                        : "Successful completed runs"
                }
                icon={Activity}
            />
        </div>
    );
}
