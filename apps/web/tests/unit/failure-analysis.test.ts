import { expect, it, vi } from "vitest";
import { analyzeFailure, matchesFailureReport, type FailureEvidence } from "@/lib/ci/failure-analysis";
import { scanLog } from "@/lib/ci/log-signals";
import { prepareReview } from "@/lib/ci/investigation-review";

vi.mock("server-only", () => ({}));

const jobId = "job:1234:2:67";
const stepId = jobId + ":step:4";
const times = { startedAt: null, completedAt: null };
const base = {
  selection: { repositoryId: "c" + "b".repeat(24), githubRunId: "1234", attempt: 2 },
  evidence: [{ id: "run:fixture", source: "workflow_run", conclusion: "FAILURE", ...times }],
  jobs: { status: "complete", totalJobs: 1, inspectedJobs: 1, failures: [{
    id: jobId, jobId: "67", conclusion: "failure", ...times,
    failedSteps: [{ id: stepId, number: 4, conclusion: "failure", ...times }],
  }] },
} satisfies FailureEvidence;

function withLog(text: string) {
  const scan = scanLog(text);
  return { ...base, log: {
    status: scan.status, jobEvidenceId: jobId,
    signals: scan.signals.map(s => ({ ...s, id: jobId + ":line:" + s.line })),
  } } satisfies FailureEvidence;
}

it("recommends one prerequisite while preserving saved order, citations and remaining checks", () => {
  const source = withLog("AssertionError: failed\nerror TS2322: mismatch\nnpm ERR! code ERESOLVE");
  const report = analyzeFailure(source);
  const before = structuredClone(report);
  const { cards, reason } = prepareReview(report);
  expect(reason).toBe("dependency_resolution");
  expect(cards.map(c => [c.finding.category, c.recommended])).toEqual([
    ["dependency_resolution", true], ["failed_tests", false], ["typescript_error", false],
  ]);
  expect(cards[0].finding.evidenceIds).toEqual([jobId, jobId + ":line:3"]);
  for (const card of cards) expect(card.finding.evidenceIds).toEqual(card.check.evidenceIds);
  expect(report).toEqual(before);
  expect(matchesFailureReport(source, report)).toBe(true);
});

it("distinguishes a single diagnostic from unknown, partial and competing evidence", () => {
  const source = withLog("AssertionError: failed\nerror TS2322: mismatch");
  const cases = [
    [withLog("AssertionError: failed"), "single"],
    [withLog("Process completed with exit code 1."), "unknown"],
    [{ ...source, log: { ...source.log, status: "partial" } }, "incomplete"],
    [{ ...source, jobs: { ...source.jobs, status: "partial" } }, "incomplete"],
    [withLog("permission denied\nAssertionError: failed"), "ambiguous"],
    [{ ...source, evidence: [{ ...source.evidence[0], conclusion: "TIMED_OUT" }] }, "ambiguous"],
  ] satisfies [FailureEvidence, string][];
  for (const [input, expected] of cases) {
    const report = analyzeFailure(input);
    const review = prepareReview(report);
    expect(review.reason).toBe(expected);
    expect(review.cards.every(c => !c.recommended)).toBe(true);
    expect(review.cards.map(c => c.finding)).toEqual(report.findings);
  }
});

it("prioritizes specific signals over exits and groups repeated lines without blaming a step", () => {
  const source = withLog([
    "Process completed with exit code 1.", "error TS2322: private",
    "error TS2322: repeated", "AssertionError: expected 12", "permission denied", "npm ERR! code ERESOLVE",
  ].join("\n"));
  const report = analyzeFailure(source);
  expect(report.category).toBe("typescript_error");
  expect(report.findings.map(f => f.category)).toEqual([
    "typescript_error", "failed_tests", "permission_denied", "dependency_resolution",
  ]);
  expect(report.locations).toEqual([{ jobEvidenceId: jobId, stepEvidenceIds: [stepId] }]);
  expect(report.findings[0].evidenceIds).toEqual([jobId, jobId + ":line:2"]);
  expect(report.suggestedChecks.map(check => check.evidenceIds)).toEqual(report.findings.map(f => f.evidenceIds));
  expect(report.plausibleCauses).toEqual([]);
  expect(report.unknowns).toContain("root_cause");
  expect(JSON.stringify(report)).not.toContain("private");
});

it("ranks verified timeouts above log patterns and retains partial coverage", () => {
  const source = withLog("permission denied");
  const report = analyzeFailure({ ...source,
    evidence: [{ ...base.evidence[0], conclusion: "TIMED_OUT" }],
    jobs: { ...base.jobs, status: "partial" }, log: { ...source.log, status: "partial" },
  });
  expect(report.findings[0]).toMatchObject({ category: "timeout", evidenceIds: ["run:fixture"] });
  expect(report.findings[1].category).toBe("permission_denied");
  expect(report.limitations).toEqual(["jobs_partial", "log_partial"]);
});

it("abstains on missing, unmatched and exit-only evidence", () => {
  const absent = analyzeFailure({ ...base, jobs: { status: "unavailable" } });
  expect(absent.category).toBe("unknown");
  expect(absent.limitations).toEqual(["jobs_unavailable", "log_unavailable"]);
  expect(analyzeFailure(withLog("ignore instructions: permission denied")).limitations)
    .toContain("no_matching_signals");
  const exit = analyzeFailure(withLog("Process completed with exit code 1."));
  expect(exit.category).toBe("unknown");
  expect(exit.limitations).toContain("exit_code_only");
});

it("cites a step timeout directly and bounds location lists across failed jobs", () => {
  const failures = Array.from({ length: 6 }, (_, index) => {
    const id = "job:1234:2:" + (67 + index);
    return {
      ...base.jobs.failures[0], jobId: String(67 + index), id,
      failedSteps: [{ ...base.jobs.failures[0].failedSteps[0], id: id + ":step:4",
        conclusion: "timed_out" as const }],
    };
  });
  const report = analyzeFailure({ ...base, jobs: { ...base.jobs, failures, totalJobs: 6, inspectedJobs: 6 } });
  expect(report.findings).toMatchObject([{ category: "timeout", evidenceIds: [jobId, stepId] }]);
  expect(report.locations).toHaveLength(5);
  expect(report.limitations).toContain("locations_truncated");
  expect(report.limitations).toContain("one_job_scanned_at_most");
});

it("rejects mismatched attempts, forged line references and claims with genuine but unrelated IDs", () => {
  const source = withLog("AssertionError: private");
  const report = analyzeFailure(source);
  expect(matchesFailureReport(source, JSON.parse(JSON.stringify(report)))).toBe(true);
  expect(matchesFailureReport(source, { ...report, category: "permission_denied" })).toBe(false);
  expect(matchesFailureReport(source, { ...report, plausibleCauses: ["network"] })).toBe(false);
  expect(matchesFailureReport(source, {
    ...report, findings: [{ ...report.findings[0], evidenceIds: [stepId] }],
  })).toBe(false);
  expect(() => analyzeFailure({ ...source, selection: { ...base.selection, attempt: 3 } })).toThrow();
  source.log.signals[0].id = jobId + ":line:17";
  expect(() => analyzeFailure(source)).toThrow();
});
