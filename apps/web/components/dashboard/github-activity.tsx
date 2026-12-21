import Link from "next/link";
import { WorkflowStatus } from "@/components/ci-history/workflow-status";
import { PullRequestStatus } from "@/components/pull-requests/pull-request-status";
import { formatDateTime } from "@/lib/formatters";
import type { DashboardStats } from "@/types/dashboard";
import type { PullRequestSummary } from "@/types/pull-request";
import type { WorkflowRunSummary } from "@/types/workflow-run";

function RecordedTime({ value }: { value: Date | null }) {
    return value ? <time dateTime={value.toISOString()}>{formatDateTime(value)}</time> : <>None recorded</>;
}

export function HistoryCoverage({ stats }: { stats: DashboardStats }) {
    return (
        <section className="rounded-xl border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-heading font-semibold">GitHub history</h2>
                <Link href="/dashboard/repositories" className="text-sm text-primary hover:underline">
                    View repositories
                </Link>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
                {stats.repositories
                    ? "Counts include retained history. Each manual sync reads up to 20 PRs and 100 CI runs per repository."
                    : "Connect a repository and run your first sync to import GitHub history."}
            </p>
            {stats.repositories > 0 && <dl className="mt-4 grid gap-4 text-sm lg:grid-cols-3">
                <div>
                    <dt className="text-muted-foreground">Latest PR sync · {stats.prImports}/{stats.repositories} synced</dt>
                    <dd className="mt-1"><RecordedTime value={stats.lastPrSync} /></dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">Latest CI sync · {stats.ciImports}/{stats.repositories} synced</dt>
                    <dd className="mt-1"><RecordedTime value={stats.lastCiSync} /></dd>
                </div>
                <div>
                    <dt className="text-muted-foreground">Latest processed PR or CI webhook</dt>
                    <dd className="mt-1"><RecordedTime value={stats.lastWebhook} /></dd>
                </div>
            </dl>}
        </section>
    );
}

export function RecentGitHubActivity({ runs, pulls }: {
    runs: WorkflowRunSummary[];
    pulls: PullRequestSummary[];
}) {
    return (
        <div className="grid gap-4 xl:grid-cols-2">
            <section className="min-w-0 rounded-xl border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-heading font-semibold">Recent workflows</h2>
                    <Link href="/dashboard/ci-history" className="text-sm text-primary hover:underline">View CI history</Link>
                </div>
                {!runs.length && <p className="mt-4 text-sm text-muted-foreground">No workflow attempts recorded yet.</p>}
                <ul className="mt-2 divide-y">
                    {runs.map(run => (
                        <li key={run.id}>
                            <Link className="flex items-center justify-between gap-3 py-3 hover:text-primary"
                                href={{ pathname: "/dashboard/ci-history", query: {
                                    repository: run.repository.id, q: run.githubRunId,
                                } }}>
                                <div className="min-w-0 text-sm">
                                    <p className="truncate font-medium">{run.workflowName} · Attempt {run.attempt}</p>
                                    <p className="truncate text-xs text-muted-foreground">{run.repository.fullName}</p>
                                    <p className="text-xs text-muted-foreground">Created <RecordedTime value={run.createdAt} /></p>
                                </div>
                                <WorkflowStatus status={run.status} conclusion={run.conclusion} />
                            </Link>
                        </li>
                    ))}
                </ul>
            </section>
            <section className="min-w-0 rounded-xl border bg-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-heading font-semibold">Recently opened pull requests</h2>
                    <Link href="/dashboard/pull-requests" className="text-sm text-primary hover:underline">View all PRs</Link>
                </div>
                {!pulls.length && <p className="mt-4 text-sm text-muted-foreground">No pull requests recorded yet.</p>}
                <ul className="mt-2 divide-y">
                    {pulls.map(pr => (
                        <li key={pr.id}>
                            <Link className="flex items-center justify-between gap-3 py-3 hover:text-primary"
                                href={{ pathname: "/dashboard/pull-requests", query: {
                                    repository: pr.repository.id, q: "#" + pr.number,
                                } }}>
                                <div className="min-w-0 text-sm">
                                    <p className="truncate font-medium">#{pr.number} · {pr.title}</p>
                                    <p className="truncate text-xs text-muted-foreground">{pr.repository.fullName}</p>
                                    <p className="text-xs text-muted-foreground">Opened <RecordedTime value={pr.openedAt} /></p>
                                </div>
                                <PullRequestStatus state={pr.state} />
                            </Link>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
