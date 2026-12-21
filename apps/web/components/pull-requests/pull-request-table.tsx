
import {
    GitPullRequest,
    GitBranch,
    UserRound,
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
import { PullRequestStatus } from "./pull-request-status";
import { CodeChanges } from "./code-changes";

import type { PullRequestSummary } from "@/types/pull-request";

interface PullRequestTableProps {
    pullRequests: PullRequestSummary[];
    filtered: boolean;
    total: number;
}

function formatDate(date: Date) {
    return new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
    }).format(date);
}

export function PullRequestTable({
    pullRequests,
    filtered,
    total,
}: PullRequestTableProps) {
    if (pullRequests.length === 0) {
        return (
            <EmptyState
                icon={GitPullRequest}
                title={filtered ? "No matching pull requests" : "No pull requests recorded"}
                description={filtered ? "Change or reset the table filters. The summary covers the workspace."
                    : "Sync a repository with pull requests or open a PR on a connected repository."}
            />
        );
    }

    return (
        <section className="min-w-0 overflow-hidden rounded-xl border bg-card">
            <div className="border-b p-5">
                <h2 className="font-heading text-lg font-semibold">
                    Pull requests
                </h2>

                <p className="mt-1 text-sm text-muted-foreground">
                    {total} {total === 1 ? "pull request" : "pull requests"} · Filters apply to this table only.
                </p>
            </div>

            <div className="overflow-x-auto">
                <Table className="min-w-[950px]">
                    <TableHeader className="bg-muted/30">
                        <TableRow>
                            <TableHead className="min-w-64 pl-5">
                                Pull request
                            </TableHead>

                            <TableHead>Repository</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead>Branches</TableHead>
                            <TableHead>Changes</TableHead>
                            <TableHead>Opened (UTC)</TableHead>
                        </TableRow>
                    </TableHeader>

                    <TableBody>
                        {pullRequests.map((pr) => (
                            <TableRow key={pr.id}>
                                <TableCell className="py-4 pl-5">
                                    <div className="flex items-start gap-3">
                                        <GitPullRequest className="mt-0.5 size-4 shrink-0 text-muted-foreground" />

                                        <div className="min-w-0 space-y-1">
                                            <p
                                                className="max-w-64 truncate font-medium"
                                                title={pr.title}
                                            >
                                                {pr.title}
                                            </p>

                                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                <span className="font-mono">
                                                    #{pr.number}
                                                </span>

                                                <span>·</span>

                                                <span className="flex items-center gap-1">
                                                    <UserRound className="size-3" />
                                                    {pr.authorLogin || "Unknown"}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </TableCell>

                                <TableCell>
                                    <div className="space-y-1">
                                        <p className="font-medium">
                                            {pr.repository.name}
                                        </p>

                                        <p className="text-xs text-muted-foreground">
                                            {pr.repository.fullName}
                                        </p>
                                    </div>
                                </TableCell>

                                <TableCell>
                                    <PullRequestStatus state={pr.state} />
                                </TableCell>

                                <TableCell>
                                    <div className="space-y-1 text-xs">
                                        <div className="flex items-center gap-1.5">
                                            <GitBranch className="size-3 text-muted-foreground" />

                                            <span
                                                className="max-w-32 truncate font-mono"
                                                title={pr.headBranch}
                                            >
                                                {pr.headBranch}
                                            </span>
                                        </div>

                                        <p className="text-muted-foreground">
                                            into {pr.baseBranch}
                                        </p>
                                    </div>
                                </TableCell>

                                <TableCell>
                                    <CodeChanges
                                        additions={pr.additions}
                                        deletions={pr.deletions}
                                        changedFiles={pr.changedFiles}
                                    />
                                </TableCell>

                                <TableCell className="text-sm text-muted-foreground">
                                    {formatDate(pr.openedAt)}
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </div>

            <div className="border-t px-5 py-3">
    <p className="text-xs text-muted-foreground">
        Showing {pullRequests.length} pull requests
    </p>
</div>
        </section>
    );
}
