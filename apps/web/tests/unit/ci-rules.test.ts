import { expect, it, vi } from "vitest";
import { extractFeatures } from "@/lib/ci/features";
import { assessPreRun } from "@/lib/ci/rules";

vi.mock("server-only", () => ({}));

const baseline = {
  schemaVersion: 1, coverage: "complete", ci: false, dependencies: false, churn: 0,
} as const;

it("returns a versioned pre-run assessment without a score for complete unmatched evidence", () => {
  expect(assessPreRun({ ...baseline, churn: 499 })).toEqual({
    stage: "PRE_RUN", ruleVersion: 1, schemaVersion: 1, severity: "low", findings: [],
  });
});

it("preserves stable ordering, feature references and actions at the inclusive threshold", () => {
  const input = { ...baseline, ci: true, dependencies: true, churn: 500 };
  const result = assessPreRun(input);
  expect(result.severity).toBe("medium");
  expect(result.findings.map(f => [f.id, f.evidence])).toEqual([
    ["CI_WORKFLOW_CHANGED", ["ci"]],
    ["DEPENDENCY_FILE_CHANGED", ["dependencies"]],
    ["LARGE_CHURN", ["churn"]],
  ]);
  for (const finding of result.findings) {
    expect(finding.severity).toBe("medium");
    expect(finding.explanation).toBeTruthy();
    expect(finding.action).toBeTruthy();
  }
  expect(assessPreRun(input)).toEqual(result);
});

it("does not treat unavailable L3 evidence as low risk", () => {
  const features = extractFeatures({
    target: { workspaceId: "w", repositoryId: "r", workflowId: "1", githubRunId: "2",
      cutoff: new Date(1000), revision: null },
    history: null, change: null,
  });
  expect(assessPreRun(features)).toMatchObject({
    severity: "unknown", findings: [{ id: "INCOMPLETE_EVIDENCE", severity: "unknown",
      evidence: ["coverage", "ci", "dependencies", "churn"] }],
  });
});

it("retains confirmed findings and identifies missing evidence separately", () => {
  expect(assessPreRun({ ...baseline, coverage: "partial", dependencies: true, ci: null }))
    .toMatchObject({ severity: "medium", findings: [
      { id: "DEPENDENCY_FILE_CHANGED" },
      { id: "INCOMPLETE_EVIDENCE", evidence: ["coverage", "ci"] },
    ] });
  expect(assessPreRun({ ...baseline, churn: null }).severity).toBe("unknown");
});

it("ignores unrelated fields and rejects unsupported schema versions", () => {
  const extra = { ...baseline, conclusion: "FAILURE", failureRate: 1 };
  expect(assessPreRun(extra)).toEqual(assessPreRun(baseline));
  // @ts-expect-error Simulate a future incompatible producer at runtime.
  expect(() => assessPreRun({ ...baseline, schemaVersion: 2 })).toThrow(RangeError);
});
