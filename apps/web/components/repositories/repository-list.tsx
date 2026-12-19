import { GitBranch } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { RepositoryCard } from "./repository-card";
import type { RepositorySummary } from "@/types/repository";

interface RepositoryListProps {
    repositories: RepositorySummary[];
    canSync: boolean;
}

export function RepositoryList({
    repositories,
    canSync,
}: RepositoryListProps) {
    if (repositories.length === 0) {
        return (
            <EmptyState
                icon={GitBranch}
                title="No repositories connected"
                description="Connect your GitHub repositories to start monitoring CI pipelines, analyzing code changes and assessing deployment risks."
            />
        );
    }

    return (
        <div className="grid gap-4 lg:grid-cols-2">
            {repositories.map((repository) => (
                <RepositoryCard
                    key={repository.id}
                    repository={repository}
                    canSync={canSync}
                />
            ))}
        </div>
    );
}
