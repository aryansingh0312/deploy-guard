
import Link from "next/link";
import {
    Workflow,
    GitBranch,
    GitCommit,
    Clock,
} from "lucide-react";

import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";

import { EmptyState } from "@/components/shared/empty-state";
import { WorkflowStatus } from "./workflow-status";

import {
    formatDuration,
    formatCommitSha,
    formatDateTime,
    getDurationMs,
} from "@/lib/formatters";

import type {
    WorkflowRunSummary,
} from "@/types/workflow-run";

interface WorkflowTableProps {
    runs: WorkflowRunSummary[];
    filtered: boolean;
    total: number;
}

export function WorkflowTable({
    runs,
    filtered,
    total,
}: WorkflowTableProps) {
    if (runs.length === 0) {
        return (
            <EmptyState
                icon={Workflow}
                title={filtered ? "No matching attempts" : "No workflow attempts recorded"}
                description={filtered ? "Change or reset the table filters. The summary covers the workspace."
                    : "Connect and sync a repository with GitHub Actions history to see its recorded attempts."}
            />
        );
    }

    return (
        <section className="min-w-0 overflow-hidden rounded-xl border bg-card">
            <div className="border-b p-5">
                <h2 className="font-heading text-lg font-semibold">
                    Workflow executions
                </h2>

                <p className="mt-1 text-sm text-muted-foreground">
                    {total} {total === 1 ? "attempt" : "attempts"} · Filters apply to this table only.
                </p>
            </div>

            <div className="overflow-x-auto">
                <Table className="min-w-[1000px]">
                    <TableHeader className="bg-muted/30">
                        <TableRow>
                            <TableHead className="pl-5">
                                Workflow
                            </TableHead>

                            <TableHead>Repository</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Branch / Commit</TableHead>
                            <TableHead>Duration</TableHead>
                            <TableHead>Started at</TableHead>
                        </TableRow>
                    </TableHeader>

                    <TableBody>
                        {runs.map((run) => {
                            const duration =
                                run.status === "COMPLETED"
                                    ? getDurationMs(
                                          run.startedAt,
                                          run.completedAt
                                      )
                                    : null;

                            return (
                                <TableRow key={run.id}>
                                    <TableCell className="py-4 pl-5">
                                        <div className="flex items-start gap-3">
                                            <Workflow className="mt-0.5 size-4 shrink-0 text-muted-foreground" />

                                            <div className="space-y-1">
                                                <p
                                                    className="max-w-56 truncate font-medium"
                                                    title={run.workflowName}
                                                >
                                                    {run.workflowName}
                                                </p>

                                                <p className="font-mono text-xs text-muted-foreground">
                                                    #{run.githubRunId}
                                                    {" · "}
                                                    Attempt {run.attempt}
                                                </p>
                                                {run.status === "COMPLETED" &&
                                                    (run.conclusion === "FAILURE" || run.conclusion === "TIMED_OUT") && (
                                                    <Link
                                                        prefetch={false}
                                                        className="text-sm font-medium text-primary underline-offset-4 hover:underline"
                                                        href={{ pathname: "/dashboard/investigator", query: {
                                                            repositoryId: run.repository.id,
                                                            githubRunId: run.githubRunId,
                                                            attempt: run.attempt,
                                                        } }}
                                                    >
                                                        Investigate
                                                        <span className="sr-only"> run {run.githubRunId} attempt {run.attempt}</span>
                                                    </Link>
                                                )}
                                            </div>
                                        </div>
                                    </TableCell>

                                    <TableCell>
                                        <div className="space-y-1">
                                            <p className="font-medium">
                                                {run.repository.name}
                                            </p>

                                            <p className="text-xs text-muted-foreground">
                                                {run.repository.fullName}
                                            </p>
                                        </div>
                                    </TableCell>

                                    <TableCell>
                                        <WorkflowStatus
                                            status={run.status}
                                            conclusion={run.conclusion}
                                        />
                                    </TableCell>

                                    <TableCell>
                                        <div className="space-y-1.5">
                                            <div className="flex items-center gap-1.5 text-xs">
                                                <GitBranch className="size-3 text-muted-foreground" />

                                                <span
                                                    className="max-w-32 truncate font-mono"
                                                    title={run.branch ?? undefined}
                                                >
                                                    {run.branch ?? "Unknown"}
                                                </span>
                                            </div>

                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                <GitCommit className="size-3" />

                                                <span
                                                    className="font-mono"
                                                    title={run.headSha}
                                                >
                                                    {formatCommitSha(
                                                        run.headSha
                                                    )}
                                                </span>
                                            </div>
                                        </div>
                                    </TableCell>

                                    <TableCell>
                                        <div className="flex items-center gap-1.5 text-sm">
                                            <Clock className="size-3.5 text-muted-foreground" />

                                            <span className="font-mono">
                                                {formatDuration(duration)}
                                            </span>
                                        </div>
                                    </TableCell>

                                    <TableCell className="text-sm text-muted-foreground">
                                        {formatDateTime(run.startedAt)}
                                    </TableCell>
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </div>
        </section>
    );
}
