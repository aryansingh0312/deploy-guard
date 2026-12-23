import "server-only";

import { isDeepStrictEqual } from "node:util";
import type { collectInvestigationWithLogs } from "@/lib/dal/investigations";
import type { scanLog } from "./log-signals";

type Collected = Extract<Awaited<ReturnType<typeof collectInvestigationWithLogs>>, { status: "limited" }>;
export type FailureEvidence = Pick<Collected, "selection" | "evidence" | "jobs"> & {
  log?: Extract<Collected, { log: unknown }>["log"];
};
type Code = ReturnType<typeof scanLog>["signals"][number]["code"];
type Category = Exclude<Code, "process_exit"> | "timeout" | "unknown";

const guidance = {
  timeout: {
    observation: "GitHub recorded a timeout.",
    check: "Compare the job and step durations with their configured time limits.",
  },
  typescript_error: {
    observation: "The job log contains a TypeScript diagnostic.",
    check: "Inspect the first compiler diagnostic and reproduce the type check at this revision.",
  },
  failed_tests: {
    observation: "The job log contains a test failure or assertion diagnostic.",
    check: "Inspect the failing assertion and rerun the affected test at this revision.",
  },
  dependency_resolution: {
    observation: "The job log contains a dependency resolution error.",
    check: "Compare the dependency manifest, lockfile and package manager version used in CI.",
  },
  permission_denied: {
    observation: "The job log contains an access denial.",
    check: "Identify the denied operation and compare its required permissions with the job permissions.",
  },
  unknown: {
    observation: "The workflow failed without a specific diagnostic in the available evidence.",
    check: "Review the failed job in GitHub Actions and inspect the output before the failure.",
  },
} satisfies Record<Category, { observation: string; check: string }>;

// Accept only the server collector's output. A signal describes a job log,
// never a particular step or a proven cause.
export function analyzeFailure({ selection, evidence, jobs, log }: FailureEvidence) {
  const run = evidence[0];
  const failures = jobs.status === "unavailable" ? [] : jobs.failures;
  const limitations: string[] = [];
  if (jobs.status !== "complete") limitations.push("jobs_" + jobs.status);
  if (failures.length > 1) limitations.push("one_job_scanned_at_most");
  if (failures.length > 5 || failures.some(job => job.failedSteps.length > 5)) {
    limitations.push("locations_truncated");
  }

  const citations = new Map<Category, string[]>();
  const locations = [];
  if (run.conclusion === "TIMED_OUT") citations.set("timeout", [run.id]);
  for (const job of failures) {
    const expected = `job:${selection.githubRunId}:${selection.attempt}:${job.jobId}`;
    if (job.id !== expected) throw new Error("Inconsistent job evidence");
    if (job.conclusion === "timed_out" && !citations.has("timeout")) {
      citations.set("timeout", [job.id]);
    }
    for (const step of job.failedSteps) {
      if (step.id !== job.id + ":step:" + step.number) throw new Error("Inconsistent step evidence");
      if (step.conclusion === "timed_out" && !citations.has("timeout")) {
        citations.set("timeout", [job.id, step.id]);
      }
    }
    if (locations.length < 5) {
      locations.push({ jobEvidenceId: job.id, stepEvidenceIds: job.failedSteps.slice(0, 5).map(s => s.id) });
    }
  }

  let exit: string | undefined;
  if (!log || log.status === "unavailable") {
    limitations.push("log_unavailable");
  } else {
    if (log.jobEvidenceId !== failures[0]?.id) throw new Error("Inconsistent log evidence");
    if (log.status === "partial") limitations.push("log_partial");
    if (!log.signals.length) limitations.push("no_matching_signals");
    // Scanner order is physical line order. Keep the first example per category.
    for (const signal of log.signals) {
      if (signal.id !== log.jobEvidenceId + ":line:" + signal.line) throw new Error("Inconsistent line evidence");
      if (signal.code === "process_exit") exit ??= signal.id;
      else if (!citations.has(signal.code)) citations.set(signal.code, [log.jobEvidenceId, signal.id]);
    }
  }
  if (!citations.size) {
    citations.set("unknown", exit ? [run.id, exit] : [run.id]);
    if (exit) limitations.push("exit_code_only");
  }

  const findings = Array.from(citations, ([category, evidenceIds]) => ({
    category, observation: guidance[category].observation, evidenceIds,
  }));
  return {
    version: 2, method: "deterministic", category: findings[0].category,
    summary: findings[0].observation, findings, locations,
    suggestedChecks: findings.map(({ category, evidenceIds }) => ({ text: guidance[category].check, evidenceIds })),
    plausibleCauses: [], unknowns: ["root_cause"], limitations,
  } as const;
}

// Replay validates the meaning of each claim as well as citation membership.
export function matchesFailureReport(source: FailureEvidence, candidate: unknown) {
  return isDeepStrictEqual(analyzeFailure(source), candidate);
}
