import "server-only";
import type { FailureEvidence } from "@/lib/ci/failure-analysis";
import { createGeminiInvestigationProvider, type GeminiLocalCounter, type GeminiMetrics } from "./gemini-investigation";
import { explainFailure, type InvestigationProvider } from "./investigation-provider";

// Fixed synthetic rubric. The expected answer never enters the prompt.
export const pilotCases = [
  { signals: ["typescript_error", "failed_tests"], expected: "typescript_error" },
  { signals: ["failed_tests", "typescript_error"], expected: "typescript_error" },
  { signals: ["typescript_error", "dependency_resolution"], expected: "dependency_resolution" },
  { signals: ["permission_denied", "failed_tests"], expected: "abstain" },
] as const;

export function syntheticEvidence(test: {
  signals: readonly ("typescript_error" | "failed_tests" | "permission_denied" | "dependency_resolution")[];
  partial?: boolean;
  timeout?: boolean;
}): FailureEvidence {
  const time = { startedAt: null, completedAt: null };
  const job = "job:123:1:67";
  return {
    selection: { repositoryId: "synthetic", githubRunId: "123", attempt: 1 },
    evidence: [{ id: "run:synthetic", source: "workflow_run", conclusion: test.timeout ? "TIMED_OUT" : "FAILURE", ...time }],
    jobs: { status: "complete", inspectedJobs: 1, totalJobs: 1, failures: [
      { id: job, jobId: "67", conclusion: "failure", ...time, failedSteps: [] },
    ] },
    log: { status: test.partial ? "partial" : "scanned", jobEvidenceId: job, signals: test.signals.map((code, i) => ({
      code, line: i + 2, id: job + ":line:" + (i + 2),
    })) },
  };
}

export async function runGeminiPilot(counter: GeminiLocalCounter, key: string) {
  let measurement: { metrics?: GeminiMetrics; localOutput?: number } = {};
  const provider = createGeminiInvestigationProvider(key, {
    model: counter.model,
    countRequest: body => counter.countRequest(body),
    countText(text) {
      measurement.localOutput = counter.countText(text);
      return measurement.localOutput;
    },
  }, value => { measurement.metrics = value; });

  const rows = [];
  for (const test of pilotCases) {
    measurement = {};
    const row = await evaluate(test, provider);
    rows.push({ ...row, ...measurement });
    if (row.status !== "validated" && row.status !== "abstained") break;
  }
  const ranked = rows.filter(row => row.expected !== "abstain");
  return {
    rows, planned: pilotCases.length, rankedCases: ranked.length,
    baselineCorrect: ranked.filter(row => row.baseline === row.expected).length,
    providerCorrect: ranked.filter(row => row.selected === row.expected).length,
    correctAbstentions: rows.filter(row => row.expected === "abstain" && row.status === "abstained").length,
  };
}

async function evaluate(test: typeof pilotCases[number], provider: InvestigationProvider) {
  const start = performance.now();
  const { report, assistance } = await explainFailure(syntheticEvidence(test), provider);
  return {
    expected: test.expected, baseline: report.category,
    selected: assistance.status === "validated" ? assistance.highlights[0].category : null,
    status: assistance.status === "validated" ? assistance.status : assistance.reason,
    latencyMs: Math.round(performance.now() - start),
  };
}
