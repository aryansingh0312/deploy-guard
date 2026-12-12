
import {
    GitBranch,
    GitPullRequest,
    Workflow,
    Lock,
    Globe,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { RepositorySummary } from "@/types/repository";

interface RepositoryCardProps {
    repository: RepositorySummary;
}

export function RepositoryCard({
    repository,
}: RepositoryCardProps) {
    const VisibilityIcon = repository.isPrivate
        ? Lock
        : Globe;

    return (
        <article className="group rounded-xl border bg-card p-5 transition-colors hover:border-primary/30">

            <div className="flex items-start gap-3">
                <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border bg-primary/5">
                    <GitBranch className="size-5 text-primary" />
                </div>

                <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate font-heading font-semibold">
                            {repository.name}
                        </h3>

                        <Badge variant="outline" className="gap-1">
                            <VisibilityIcon className="size-3" />
                            {repository.isPrivate
                                ? "Private"
                                : "Public"}
                        </Badge>
                    </div>

                    <p className="mt-1 truncate text-xs text-muted-foreground">
                        {repository.fullName}
                    </p>
                </div>
            </div>

            <p className="mt-4 line-clamp-2 min-h-10 text-sm text-muted-foreground">
                {repository.description ||
                    "No description provided."}
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3 border-t pt-4 text-xs text-muted-foreground">

                <span className="flex items-center gap-1.5">
                    <GitBranch className="size-3.5" />
                    {repository.defaultBranch}
                </span>

                <span className="flex items-center gap-1.5">
                    <GitPullRequest className="size-3.5" />
                    {repository._count.pullRequests} PRs
                </span>

                <span className="flex items-center gap-1.5">
                    <Workflow className="size-3.5" />
                    {repository._count.workflowRuns} CI runs
                </span>

            </div>
        </article>
    );
}
