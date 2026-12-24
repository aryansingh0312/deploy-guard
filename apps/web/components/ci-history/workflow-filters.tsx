
"use client";

import Form from "next/form";
import Link from "next/link";

import {
    Search,
    X,
} from "lucide-react";

import {
    Button,
    buttonVariants,
} from "@/components/ui/button";

interface RepositoryOption {
    id: string;
    name: string;
}

interface WorkflowFiltersProps {
    repositories: RepositoryOption[];

    filters: {
        githubRunId?: string;
        attempt?: string;
        search?: string;
        status?: string;
        conclusion?: string;
        repositoryId?: string;
    };
}

export function WorkflowFilters({
    repositories,
    filters,
}: WorkflowFiltersProps) {
    const hasFilters = Object.values(filters).some(Boolean);

    const selectClassName =
        "h-10 min-w-0 rounded-lg border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

    return (
        <Form
            action="/dashboard/ci-history"
            scroll={false}
            className="space-y-3 rounded-xl border bg-card p-4"
        >
            <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                    <input
                        name="q"
                        type="search"
                        maxLength={200}
                        defaultValue={filters.search ?? ""}
                        aria-label="Search workflows"
                        placeholder="Search workflows, branches or commits..."
                        className="h-10 w-full rounded-lg border bg-background pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    />
                </div>

                <Button type="submit">
                    <Search className="size-4" />
                    Apply filters
                </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-sm">
                    Run ID
                    <input name="run" inputMode="numeric" pattern="[1-9][0-9]{0,19}"
                        maxLength={20} defaultValue={filters.githubRunId ?? ""}
                        placeholder="All runs" className={selectClassName + " w-44"} />
                </label>
                <label className="flex items-center gap-2 text-sm">
                    Attempt
                    <input name="attempt" type="number" min={1} max={2147483647}
                        defaultValue={filters.attempt ?? ""} placeholder="All"
                        className={selectClassName + " w-24"} />
                </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <select
                    name="repository"
                    aria-label="Filter by repository"
                    defaultValue={filters.repositoryId ?? ""}
                    className={selectClassName}
                >
                    <option value="">All repositories</option>

                    {repositories.map((repository) => (
                        <option
                            key={repository.id}
                            value={repository.id}
                        >
                            {repository.name}
                        </option>
                    ))}
                </select>

                <select
                    name="status"
                    aria-label="Filter by workflow status"
                    defaultValue={filters.status ?? ""}
                    className={selectClassName}
                >
                    <option value="">All statuses</option>
                    <option value="QUEUED">Queued</option>
                    <option value="IN_PROGRESS">In progress</option>
                    <option value="COMPLETED">Completed</option>
                    <option value="UNKNOWN">Unknown</option>
                </select>

                <select
                    name="conclusion"
                    aria-label="Filter by workflow outcome"
                    defaultValue={filters.conclusion ?? ""}
                    className={selectClassName}
                >
                    <option value="">All outcomes</option>
                    <option value="SUCCESS">Success</option>
                    <option value="FAILURE">Failure</option>
                    <option value="CANCELLED">Cancelled</option>
                    <option value="SKIPPED">Skipped</option>
                    <option value="TIMED_OUT">Timed out</option>
                    <option value="ACTION_REQUIRED">Action required</option>
                    <option value="NEUTRAL">Neutral</option>
                    <option value="OTHER">Other</option>
                </select>

                {hasFilters && (
                    <Link
                        href="/dashboard/ci-history"
                        scroll={false}
                        className={buttonVariants({
                            variant: "ghost",
                        })}
                    >
                        <X className="size-4" />
                        Reset
                    </Link>
                )}
            </div>
        </Form>
    );
}
