import Link from "next/link";
import { WorkflowStatus } from "@/components/ci-history/workflow-status";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { getModelAnalytics } from "@/lib/dal/model-analytics";
import { formatDateTime } from "@/lib/formatters";
import evaluation from "../../../../datasets/ghalogs-evaluation.json";

type Analytics = Awaited<ReturnType<typeof getModelAnalytics>>;
const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 2 });
const link = "text-primary underline underline-offset-4 focus-visible:outline-ring";

export function WorkspaceMetrics({ data }: { data: Analytics }) {
  const { counts, coverage } = data;
  const metrics = [
    ["Check coverage", coverage === null ? "—" : percent.format(coverage), counts.checked + " of " + counts.total + " snapshots"],
    ["Latest checks", counts.checked, counts.unavailable + " unavailable · " + counts.errors + " errors"],
    ["Binary outcomes", counts.outcomes, "Completed success or failure"],
    ["Scored pairs", counts.pairs, "Pre-run score and binary outcome"],
  ] as const;
  return <section aria-label="Workspace coverage" className="space-y-3">
    <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {metrics.map(([title, value, caption]) => (
        <div key={title} className="rounded-xl border bg-card p-4">
          <dt className="text-sm font-medium">{title}</dt>
          <dd className="mt-2 font-mono text-2xl">{value}</dd>
          <dd className="mt-1 text-xs text-muted-foreground">{caption}</dd>
        </div>
      ))}
    </dl>
    <p className="text-sm text-muted-foreground">Coverage counts a recorded check even when it failed or returned no score.
      Live precision, recall and F1 are unavailable because no model is approved for live scoring.</p>
  </section>;
}

export function PredictionHistory({ items }: Pick<Analytics, "items">) {
  return <Card>
    <CardContent>
      <h2 className="font-heading text-lg font-semibold">Prediction history</h2>
      <p className="text-muted-foreground">Latest check per first workflow attempt. Retries count once.</p>
      {!items.length ? <p className="mt-4">No pre-run snapshots yet. <Link className={link}
        href="/dashboard/repositories">View connected repositories</Link></p> :
        <ul className="mt-3 divide-y">
          {items.map(row => (
            <li key={row.id} className="grid items-start gap-3 py-4 md:grid-cols-[1fr_1.3fr_auto]">
              <div className="min-w-0 space-y-1">
                <h3 className="break-all font-medium">{row.fullName}</h3>
                <Link className={link} href={{ pathname: "/dashboard/ci-history",
                  query: { repository: row.repositoryId, run: row.githubRunId, attempt: 1 } }}>
                  Run #{row.githubRunId}
                </Link>
                <p className="text-xs text-muted-foreground">Cutoff {formatDateTime(row.cutoff)}</p>
              </div>
              <div className="space-y-1">
                <Badge variant="outline">{row.prediction?.label ?? "No check recorded"}</Badge>
                {row.prediction && <>
                  <p>{row.prediction.message}</p>
                  <p className="text-xs text-muted-foreground">Check {row.prediction.attempt} · {formatDateTime(row.prediction.recordedAt)}</p>
                </>}
              </div>
              <div>
                <span className="sr-only">Workflow outcome </span>
                {!row.status ? "No matching run" : row.status === "COMPLETED" && !row.conclusion ?
                  "Outcome unavailable" : <WorkflowStatus status={row.status} conclusion={row.conclusion} />}
              </div>
            </li>
          ))}
        </ul>}
    </CardContent>
  </Card>;
}

export function OfflineBenchmark() {
  const samples = [
    ["Chronological", evaluation.test.overall],
    ["Unseen repositories", evaluation.unseen.overall],
  ] as const;
  return <Card>
    <CardContent className="space-y-3">
      <h2 className="font-heading text-lg font-semibold">Offline benchmark · GHALogs</h2>
      <p>Historical GitHub Actions runs from November 2023, separate from your workspace.
        The logistic regression baseline flagged every PR run and missed every push failure.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {samples.map(([label, sample]) => (
          <section key={label} className="space-y-3 rounded-lg border p-4">
            <h3 className="font-medium">{label} · {sample.rows.toLocaleString("en-US")} runs</h3>
            <dl className="grid grid-cols-3 gap-2">
              {([["Precision", sample.precision], ["Recall", sample.recall], ["F1", sample.f1]] as const)
                .map(([name, value]) => <div key={name}>
                  <dt className="text-xs text-muted-foreground">{name}</dt>
                  <dd className="font-mono">{value == null ? "—" : percent.format(value)}</dd>
                </div>)}
            </dl>
          </section>
        ))}
      </div>
      <p className="text-muted-foreground">Precision measures how often alerts were correct. Recall measures how many failures
        were caught. F1 is their harmonic mean. The validation threshold was {percent.format(evaluation.threshold)}.</p>
      <p className="text-xs text-muted-foreground">Derived by DeployGuard from{" "}
        <a className={link} href="https://doi.org/10.5281/zenodo.10154920">GHALogs</a> by Florent Moriconi, Thomas Durieux,
        Jean-Rémi Falleri, Aurélien Francillon and Raphaël Troncy ·{" "}
        <a className={link} href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>
      </p>
    </CardContent>
  </Card>;
}
