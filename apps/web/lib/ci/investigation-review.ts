import "server-only";
import type { analyzeFailure } from "./failure-analysis";

type Report = ReturnType<typeof analyzeFailure>;
type Diagnostic = Pick<Report["findings"][number], "category" | "evidenceIds">;

// Works on verified report citations or their one-to-one evaluation aliases.
// Select only a starting point. The saved report has its own evidence order.
export function firstCheck<T extends Diagnostic>(findings: readonly T[], limitations: readonly string[]) {
  if (findings.length === 0 || findings.some(f => f.category === "unknown")) {
    return { first: null, reason: "unknown" } as const;
  }
  if (limitations.length) return { first: null, reason: "incomplete" } as const;
  if (findings.length === 1) return { first: null, reason: "single" } as const;
  if (findings.some(f => f.category === "timeout" || f.category === "permission_denied")) {
    return { first: null, reason: "ambiguous" } as const;
  }
  const job = findings[0].evidenceIds[0];
  if (!job || findings.some(f => f.evidenceIds[0] !== job || !f.evidenceIds[1])) {
    return { first: null, reason: "unrelated" } as const;
  }
  for (const category of ["dependency_resolution", "typescript_error"] as const) {
    const first = findings.find(f => f.category === category);
    if (first) return { first, reason: category } as const;
  }
  return { first: null, reason: "ambiguous" } as const;
}

export function prepareReview(report: Report) {
  const { first, reason } = firstCheck(report.findings, report.limitations);
  const cards = report.findings.map((finding, index) => ({
    finding, check: report.suggestedChecks[index], recommended: finding === first,
  }));
  if (first) cards.sort((a, b) => Number(b.recommended) - Number(a.recommended));
  return { reason, cards };
}
