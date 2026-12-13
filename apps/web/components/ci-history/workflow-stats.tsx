
import {
    Workflow,
    Activity,
    CircleX,
    Timer,
} from "lucide-react";

import { MetricCard } from "@/components/dashboard/metric-card";
import { formatDuration } from "@/lib/formatters";

import type { WorkflowRunStats } from "@/types/workflow-run";

interface WorkflowStatsProps {
    stats: WorkflowRunStats;
}

export function WorkflowStats({
    stats,
}: WorkflowStatsProps) {
    return (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <MetricCard
                title="Workflow runs"
                value={String(stats.total)}
                description={`${stats.inProgress} running · ${stats.queued} queued`}
                icon={Workflow}
            />

            <MetricCard
                title="Success rate"
                value={
                    stats.successRate === null
                        ? "—"
                        : `${stats.successRate}%`
                }
                description="Successful completed attempts"
                icon={Activity}
                valueClassName="text-emerald-600 dark:text-emerald-400"
            />

            <MetricCard
                title="Failed runs"
                value={String(stats.failed)}
                description="Completed with failure"
                icon={CircleX}
                valueClassName="text-rose-600 dark:text-rose-400"
            />

            <MetricCard
                title="Avg. duration"
                value={formatDuration(stats.averageDurationMs)}
                description="Completed runs with valid timestamps"
                icon={Timer}
            />
        </div>
    );
}
