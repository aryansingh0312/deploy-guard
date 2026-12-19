
import {
    GitBranch,
    GitPullRequest,
    Workflow,
    Lock,
    Globe,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { SyncButton } from "./sync-button";
import { formatDateTime, formatDuration, getDurationMs } from "@/lib/formatters";
import type { RepositorySummary, SyncSummary } from "@/types/repository";

interface RepositoryCardProps {
    repository: RepositorySummary;
    canSync?: boolean;
}

const connectionLabels = {
    ACTIVE: "Connected",
    SUSPENDED: "Suspended",
    REVOKED: "Revoked",
};

const jobLabels = {
    PENDING: "Pending", RUNNING: "Running", SUCCEEDED: "Succeeded",
    PARTIAL: "Partially synced", FAILED: "Failed", INTERRUPTED: "Interrupted",
};

function LatestSync({ job }: { job: SyncSummary }) {
    const duration = getDurationMs(job.startedAt, job.finishedAt);
    const interrupted = job.status === "INTERRUPTED";
    const time = interrupted ? job.createdAt : job.finishedAt ?? job.startedAt ?? job.createdAt;
    return (
        <div className="mt-4 space-y-1 border-t pt-3 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Latest sync · {jobLabels[job.status]}</p>
            <p>{interrupted && "Requested "}<time dateTime={time.toISOString()}>{formatDateTime(time)}</time>
                {!interrupted && duration !== null && <> · {duration < 1000 ? duration + " ms" : formatDuration(duration)}</>}
                {job.retries > 0 && <> · {job.retries} {job.retries === 1 ? "retry" : "retries"}</>}
            </p>
            {(job.pullsRead !== null || job.runsRead !== null) && (
                <p>Read this sync · PRs {job.pullsRead ?? "unavailable"} · CI runs {job.runsRead ?? "unavailable"}</p>
            )}
            {job.retryAt && <p>GitHub rate limit · Retry after {job.retryAt.toUTCString()}</p>}
        </div>
    );
}

function HistoryCount({ label, count, syncedAt, icon: Icon }: {
    label: string;
    count: number;
    syncedAt: Date | null;
    icon: typeof Workflow;
}) {
    return (
        <div className="min-w-0">
            <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Icon aria-hidden="true" className="size-3.5" />{label}
            </dt>
            <dd className="mt-1 font-mono text-lg">
                {count > 0 || syncedAt ? count : "—"}
            </dd>
            <dd className="text-xs text-muted-foreground">
                {syncedAt ? (
                    <time dateTime={syncedAt.toISOString()}>{formatDateTime(syncedAt)}</time>
                ) : count > 0 ? "Stored locally" : "Never synced"}
            </dd>
        </div>
    );
}

export function RepositoryCard({
    repository,
    canSync,
}: RepositoryCardProps) {
    const VisibilityIcon = repository.isPrivate
        ? Lock
        : Globe;
    const connection = repository.githubInstallation?.status;
    const { pullRequestsSyncedAt, workflowRunsSyncedAt, lastSyncFailedAt } = repository;
    const failed = lastSyncFailedAt && (
        !pullRequestsSyncedAt || !workflowRunsSyncedAt ||
        lastSyncFailedAt > pullRequestsSyncedAt || lastSyncFailedAt > workflowRunsSyncedAt
    );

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

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 wrap-anywhere font-mono text-xs text-muted-foreground">
                    <GitBranch aria-hidden="true" className="size-3.5 shrink-0" />
                    {repository.defaultBranch}
                </span>
                <Badge variant={connection === "ACTIVE" ? "secondary" : "outline"}>
                    {connection ? connectionLabels[connection] : "Not linked"}
                </Badge>
            </div>
            <h4 className="mt-4 border-t pt-4 text-sm font-medium">Last successful sync</h4>
            <dl className="mt-3 grid grid-cols-2 gap-4">
                <HistoryCount label="Pull requests" icon={GitPullRequest}
                    count={repository._count.pullRequests} syncedAt={pullRequestsSyncedAt} />
                <HistoryCount label="CI runs" icon={Workflow}
                    count={repository._count.workflowRuns} syncedAt={workflowRunsSyncedAt} />
            </dl>
            {repository.latestSync && <LatestSync job={repository.latestSync} />}
            {failed && (
                <p className="mt-3 text-xs text-destructive">
                    Sync failed {formatDateTime(lastSyncFailedAt)}. History may be incomplete.
                </p>
            )}
            {canSync && connection === "ACTIVE" && <SyncButton id={repository.id} />}
        </article>
    );
}
