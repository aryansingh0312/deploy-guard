import { refresh } from "next/cache";
import { prepareReview } from "@/lib/ci/investigation-review";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { investigationInput } from "@/lib/ci/investigation";
import { getOrCreateInvestigation, getSavedInvestigation } from "@/lib/dal/saved-investigations";
import { getCurrentWorkspace, requireWorkspacePermission } from "@/lib/dal/workspaces";
import { formatDateTime } from "@/lib/formatters";
import { hasPermission } from "@/lib/permissions";
import type { SearchParams } from "@/lib/search-params";
import { RefreshButton, StartButton } from "./controls";

export type Props = { searchParams: Promise<SearchParams> };

const limits: Record<string, string> = {
  jobs_unavailable: "Job details were unavailable.",
  jobs_partial: "Only some jobs were inspected.",
  one_job_scanned_at_most: "At most one failed job log was checked.",
  locations_truncated: "Only the first few failure locations are shown.",
  log_unavailable: "No job log was available for analysis.",
  log_partial: "Only part of the job log was scanned.",
  no_matching_signals: "The scanner found no recognized diagnostic.",
  exit_code_only: "An exit code alone cannot explain the failure.",
};

const reviewReasons = {
  dependency_resolution: "Check dependencies first. Missing packages can prevent compilation or tests from running.",
  typescript_error: "Check compilation first. A failed build can prevent a reliable test rerun.",
  single: "One diagnostic was found. Use its suggested check to investigate.",
  unknown: "No specific diagnostic was identified. Inspect the failed job in GitHub Actions.",
  incomplete: "Coverage is incomplete. Review the missing evidence before choosing a starting point.",
  ambiguous: "A timeout or access denial can occur alongside another failure. Compare the affected steps in GitHub Actions.",
  unrelated: "The findings lack a shared job reference. Check each job separately.",
} satisfies Record<ReturnType<typeof prepareReview>["reason"], string>;

function citation(id: string) {
  const [source, , , job, kind, number] = id.split(":");
  if (source === "run") return "Workflow outcome";
  return "Job " + job + (kind ? " · " + kind + " " + number : "");
}

export async function Investigation({ searchParams }: Props) {
  const query = await searchParams;
  const parsed = investigationInput.safeParse({
    ...query, attempt: typeof query.attempt === "string" && /^[1-9]\d{0,9}$/.test(query.attempt)
      ? Number(query.attempt) : undefined,
  });
  if (!parsed.success) return <section className="space-y-4 rounded-xl border bg-card p-6">
    <h2 className="font-heading text-xl font-semibold">Choose a workflow attempt</h2>
    <p>Select a failed or timed-out attempt in CI History. Use Investigate under the workflow name to open its report or start a new investigation.</p>
    <div className="flex flex-wrap gap-3">
      <Link className={buttonVariants()} href="/dashboard/ci-history?conclusion=FAILURE">View failures</Link>
      <Link className={buttonVariants({ variant: "outline" })} href="/dashboard/ci-history?conclusion=TIMED_OUT">View timeouts</Link>
    </div>
  </section>;
  const selection = parsed.data;
  const result = await getSavedInvestigation(selection);
  if (result.status === "unavailable" || result.status === "invalid_selection") {
    return <p role="alert">This attempt or its report is unavailable. Choose another attempt in CI History.</p>;
  }

  async function start() {
    "use server";
    const saved = await getOrCreateInvestigation(selection);
    if (saved.status !== "limited" && saved.status !== "running") {
      throw new Error("Investigation unavailable");
    }
    refresh();
  }

  const attempt = <p className="font-mono text-sm">Run #{selection.githubRunId} · Attempt {selection.attempt}</p>;
  if (result.status === "running") return <section className="space-y-4 rounded-xl border bg-card p-6">
    {attempt}
    <p role="status">Investigation in progress. Check again shortly.</p>
    <RefreshButton />
  </section>;
  if (result.status !== "limited") {
    const workspace = await getCurrentWorkspace();
    const member = await requireWorkspacePermission(workspace.id, "repository:read");
    return <section className="space-y-4 rounded-xl border bg-card p-6">
      {attempt}
      <p>{result.status === "failed" ? "The last investigation didn’t finish." : "No saved investigation yet."}</p>
      {hasPermission(member.role, "repository:connect") ? <>
        <p className="max-w-prose text-sm text-muted-foreground">
          Check available GitHub job details and scan up to one failed job log.
          DeployGuard saves the findings and evidence references without storing raw logs.
          Limited results are saved even when logs are unavailable.
        </p>
        <form action={start}><StartButton retry={result.status === "failed"} /></form>
      </> : <p>Ask a workspace administrator to start an investigation.</p>}
    </section>;
  }

  const { report, assistance } = result;
  const { reason, cards } = prepareReview(report);
  const notes = assistance.status === "validated" ? assistance.highlights : [];
  return <>
    <section className="space-y-2 rounded-xl border bg-card p-5">
      {attempt}
      <p className="text-sm text-muted-foreground">
        {result.evidence[0].conclusion === "TIMED_OUT" ? "Timed out" : "Failed"} · Saved {formatDateTime(result.finishedAt)}
      </p>
      <p>Rule-based analysis · Root cause unconfirmed</p>
    </section>
    <h2 className="font-heading text-xl font-semibold">Findings and next checks</h2>
    <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
      {!cards[0]?.recommended && reason !== "single" && <strong className="text-foreground">No priority assigned. </strong>}
      {reviewReasons[reason]}
    </p>
    {cards.map(({ finding, check, recommended }) => <article key={finding.category}
      className={`space-y-3 rounded-xl border bg-card p-5 ${recommended ? "border-primary/50" : ""}`}>
      {recommended && <p className="text-sm font-medium text-primary">Check first</p>}
      <h3 className="font-semibold capitalize">{finding.category.replaceAll("_", " ")}</h3>
      <p>{finding.observation}</p>
      <p className="font-mono text-xs text-muted-foreground">{finding.evidenceIds.map(citation).join(" / ")}</p>
      <p className="border-l-2 border-primary pl-3"><strong>Next check</strong> · {check.text}</p>
    </article>)}
    {notes.length > 0 && <details className="rounded-xl border bg-card p-5 text-sm">
      <summary className="cursor-pointer font-medium">Saved provider highlights</summary>
      <p className="mt-3 text-muted-foreground">The provider selected these topics. DeployGuard supplies the explanations and sets the review order independently.</p>
      {notes.map(note => <div key={note.category} className="mt-3 space-y-1">
        <p>{note.explanation}</p>
        <p className="font-mono text-xs text-muted-foreground">{note.evidenceIds.map(citation).join(" / ")}</p>
      </div>)}
    </details>}
    <section className="space-y-2 text-sm">
      <h2 className="font-heading text-lg font-semibold">Evidence coverage</h2>
      {report.locations.map(location => <p key={location.jobEvidenceId}>
        {location.stepEvidenceIds.length ? location.stepEvidenceIds.map(citation).join(", ") : citation(location.jobEvidenceId)}
      </p>)}
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
        {report.limitations.map(code => <li key={code}>{limits[code] ?? code.replaceAll("_", " ")}</li>)}
      </ul>
    </section>
  </>;
}
