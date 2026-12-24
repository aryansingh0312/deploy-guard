import Link from "next/link";
import { GitCommitHorizontal, Workflow } from "lucide-react";
import { WorkflowStatus } from "@/components/ci-history/workflow-status";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { AssessmentItem } from "@/lib/dal/assessments";
import { formatCommitSha, formatDateTime } from "@/lib/formatters";

const titles = {
  CI_WORKFLOW_CHANGED: "CI workflow changed",
  DEPENDENCY_FILE_CHANGED: "Dependency file changed",
  LARGE_CHURN: "Large change",
  INCOMPLETE_EVIDENCE: "Incomplete evidence",
};
const labels = { low: "Low", medium: "Medium", unknown: "Unknown" };
const fields = { coverage: "Coverage", ci: "CI files", dependencies: "Dependencies", churn: "Churn" };

function inactiveInvestigation(workflow: AssessmentItem["workflow"]) {
  if (!workflow || workflow.status === "UNKNOWN") return "Unavailable";
  if (workflow.status !== "COMPLETED") return "Awaiting completion";
  if (!workflow.conclusion || workflow.conclusion === "FAILURE" || workflow.conclusion === "TIMED_OUT") {
    return "Unavailable";
  }
  return "Not applicable";
}

export function AssessmentCard({ item }: { item: AssessmentItem }) {
  const { repository, report, cutoff, githubRunId, headSha, pullNumber, prediction } = item;
  const { workflow } = item;
  const history = new URLSearchParams({ repository: repository.id, run: githubRunId, attempt: String(item.attempt) });
  const commit = new URLSearchParams({ repository: repository.id, q: headSha });
  const link = "inline-flex items-center gap-1.5 hover:text-primary hover:underline focus-visible:outline-ring";
  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 break-all font-heading text-base font-semibold">
            <Link className={link} href={{ pathname: "/dashboard/repositories",
              query: { repository: repository.id } }}>{repository.fullName}</Link>
          </h2>
          {pullNumber ? (
            <Link className={badgeVariants({ variant: "outline" })}
              href={{ pathname: "/dashboard/pull-requests",
                query: { repository: repository.id, q: "#" + pullNumber } }}>
              PR #{pullNumber}
            </Link>
          ) : (
            <Badge variant="outline">{item.trigger === "push" ? "Push" : "Pull request"}</Badge>
          )}
          <time dateTime={cutoff.toISOString()} className="text-xs text-muted-foreground sm:ml-auto">
            {formatDateTime(cutoff)}
          </time>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
          <Link className={link} href={"/dashboard/ci-history?" + history}>
            <Workflow aria-hidden className="size-4" /> Run #{githubRunId} · Attempt {item.attempt}
          </Link>
          <Link className={link} href={"/dashboard/ci-history?" + commit} title={headSha}>
            <GitCommitHorizontal aria-hidden className="size-4" />
            <code>{formatCommitSha(headSha)}</code>
          </Link>
        </div>
        {report ? (
          <>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-muted/50 px-3 py-2.5">
              <Badge variant="outline" className={report.severity === "medium" ? "text-warning" :
                report.severity === "low" ? "text-success" : "text-muted-foreground"}>
                {labels[report.severity]} severity
              </Badge>
              <span>Evidence {report.evidence.coverage}</span>
              <span>Files changed <b className="font-mono">{report.filesChanged ?? "—"}</b></span>
              <span>Churn <b className="font-mono">{report.evidence.churn ?? "—"}</b></span>
            </div>
            {report.findings.length === 0 ? (
              <p>No review rules matched the available evidence.</p>
            ) : (
              <details>
                <summary className="cursor-pointer font-medium text-primary focus-visible:outline-ring">
                  {report.findings.length === 1 ? titles[report.findings[0].id] :
                    report.findings.length + " findings"} · Review actions
                </summary>
                <ul className="mt-3 divide-y">
                  {report.findings.map(finding => (
                    <li key={finding.id} className="space-y-1.5 py-3">
                      <h3 className="font-medium">{titles[finding.id]}</h3>
                      <p className="text-muted-foreground">{finding.explanation}</p>
                      <p>{finding.action}</p>
                      <p className="text-xs text-muted-foreground">
                        {finding.evidence.map(key => fields[key] + " " + (report.evidence[key] ?? "unknown")).join(" · ")}
                      </p>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">Pre-run rules v{report.ruleVersion} · Feature schema v{report.schemaVersion}</p>
              </details>
            )}
          </>
        ) : (
          <p className="text-muted-foreground">Assessment details unavailable. The saved findings could not be verified.</p>
        )}
        <section aria-label="ML prediction" className="space-y-1.5 border-t pt-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">ML prediction</h3>
            <Badge variant="outline">{prediction?.label ?? "No attempt recorded"}</Badge>
            {prediction && (
              <span className="text-xs text-muted-foreground sm:ml-auto">
                ML attempt {prediction.attempt} · Recorded{" "}
                <time dateTime={prediction.recordedAt.toISOString()}>
                  {formatDateTime(prediction.recordedAt)}
                </time>
              </span>
            )}
          </div>
          {prediction && <p className="text-muted-foreground">{prediction.message}</p>}
        </section>
        <dl className="grid gap-3 border-t pt-3 text-sm lg:grid-cols-2">
          <div className="flex flex-wrap items-center gap-2">
            <dt className="font-medium">Workflow outcome</dt>
            <dd>
              {!workflow ? "No matching attempt recorded" :
                workflow.status === "COMPLETED" && !workflow.conclusion ? "Outcome unavailable" :
                  <WorkflowStatus status={workflow.status} conclusion={workflow.conclusion} />}
            </dd>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <dt className="font-medium">Investigation</dt>
            <dd className="flex flex-wrap items-center gap-2">
              {workflow?.investigation ? (
                <>
                  <Badge variant="outline">{workflow.investigation}</Badge>
                  <Link prefetch={false} className="text-primary underline underline-offset-4 focus-visible:outline-ring"
                    href={{ pathname: "/dashboard/investigator", query: {
                      repositoryId: repository.id, githubRunId, attempt: item.attempt,
                    } }}>
                    Open Investigator
                    <span className="sr-only"> for run {githubRunId} attempt {item.attempt}</span>
                  </Link>
                </>
              ) : inactiveInvestigation(workflow)}
            </dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  );
}
