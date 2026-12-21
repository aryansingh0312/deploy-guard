import "server-only";

import type { extractFeatures } from "./features";

type Features = ReturnType<typeof extractFeatures>;
type RuleInput = Pick<Features, "schemaVersion" | "coverage" | "ci" | "dependencies" | "churn">;
type EvidenceKey = Exclude<keyof RuleInput, "schemaVersion">;

const churnThreshold = 500;
type Finding = {
  id: "CI_WORKFLOW_CHANGED" | "DEPENDENCY_FILE_CHANGED" | "LARGE_CHURN" | "INCOMPLETE_EVIDENCE";
  severity: "medium" | "unknown";
  evidence: readonly EvidenceKey[];
  explanation: string;
  action: string;
};

// Only consume the pre-run projection. Never query current checks from this stage.
export function assessPreRun(features: RuleInput) {
  if (features.schemaVersion !== 1) throw new RangeError("Unsupported CI feature schema");
  const findings: Finding[] = [];
  if (features.ci === true) {
    findings.push({
      id: "CI_WORKFLOW_CHANGED", severity: "medium", evidence: ["ci"],
      explanation: "A GitHub Actions workflow changed, which can affect which checks run.",
      action: "Review workflow triggers, permissions and required jobs.",
    });
  }
  if (features.dependencies === true) {
    findings.push({
      id: "DEPENDENCY_FILE_CHANGED", severity: "medium", evidence: ["dependencies"],
      explanation: "A dependency manifest or lockfile changed, which can affect installed versions.",
      action: "Review version changes and verify a clean install in CI.",
    });
  }
  if (features.churn !== null && features.churn >= churnThreshold) {
    findings.push({
      id: "LARGE_CHURN", severity: "medium", evidence: ["churn"],
      explanation: `The change adds and removes ${features.churn} lines in total, meeting the ${churnThreshold}-line review threshold.`,
      action: "Review the change in smaller sections and check test coverage for affected behavior.",
    });
  }

  const missing: EvidenceKey[] = [];
  if (features.coverage !== "complete") missing.push("coverage");
  if (features.ci === null) missing.push("ci");
  if (features.dependencies === null) missing.push("dependencies");
  if (features.churn === null) missing.push("churn");
  if (missing.length) {
    findings.push({
      id: "INCOMPLETE_EVIDENCE", severity: "unknown", evidence: missing,
      explanation: "The pre-run change evidence is incomplete.",
      action: "Review the full change manually. Keep later evidence separate from this assessment.",
    });
  }

  const severity = findings.some(finding => finding.severity === "medium")
    ? "medium" : missing.length ? "unknown" : "low";
  return {
    stage: "PRE_RUN", ruleVersion: 1, schemaVersion: features.schemaVersion,
    severity, findings,
  } as const;
}
