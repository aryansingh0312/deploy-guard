import { GitBranch, Lock, Globe } from "lucide-react";

import { MetricCard } from "@/components/dashboard/metric-card";
import type { RepositorySummary } from "@/types/repository";

interface RepositoryStatsProps {
    repositories: RepositorySummary[];
}

export function RepositoryStats({
    repositories,
}: RepositoryStatsProps) {
    const total = repositories.length;

    const privateCount = repositories.filter(
        (repository) => repository.isPrivate
    ).length;

    const publicCount = total - privateCount;

    return (
        <div className="grid gap-4 sm:grid-cols-3">
            <MetricCard
                title="Total repositories"
                value={String(total)}
                icon={GitBranch}
                description={`${repositories.filter((repo) => repo.githubInstallation?.status === "ACTIVE").length} connected to GitHub`}
            />

            <MetricCard
                title="Private repositories"
                value={String(privateCount)}
                icon={Lock}
                description="Restricted access"
            />

            <MetricCard
                title="Public repositories"
                value={String(publicCount)}
                icon={Globe}
                description="Publicly accessible"
            />
        </div>
    );
}
