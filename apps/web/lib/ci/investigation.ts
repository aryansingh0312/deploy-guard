import "server-only";

import { z } from "zod";

export const investigationInput = z.strictObject({
  repositoryId: z.cuid(),
  githubRunId: z.string().regex(/^[1-9][0-9]{0,19}$/),
  attempt: z.int().positive().max(2147483647),
});

export const runEvidence = z.strictObject({
  id: z.cuid(),
  conclusion: z.enum(["FAILURE", "TIMED_OUT"]),
  startedAt: z.date().nullable(),
  completedAt: z.date().nullable(),
});

type Evidence = z.infer<typeof runEvidence>;

// A conclusion establishes an outcome, never its underlying cause. Only
// reviewed display text may cross this boundary in the run-only contract.
const outcomes = {
  FAILURE: {
    category: "unknown",
    summary: "The workflow failed. The run record does not identify the failing step.",
    check: "Open this attempt in CI History and inspect the first failed job in GitHub Actions.",
  },
  TIMED_OUT: {
    category: "timeout",
    summary: "The workflow timed out. The run record does not identify what delayed it.",
    check: "Compare job durations with the configured time limits for this attempt.",
  },
} as const;

// Build the validator from trusted evidence, independently of any proposed report.
export function reportSchema(evidence: Evidence) {
  const { category, summary, check } = outcomes[evidence.conclusion];
  const citations = z.tuple([z.literal("run:" + evidence.id)]);
  return z.strictObject({
    version: z.literal(1),
    summary: z.literal(summary),
    findings: z.tuple([z.strictObject({
      category: z.literal(category),
      conclusion: z.literal(evidence.conclusion),
      evidenceIds: citations,
    })]),
    plausibleCauses: z.tuple([]),
    suggestedChecks: z.tuple([z.strictObject({ text: z.literal(check), evidenceIds: citations })]),
    unknowns: z.tuple([z.literal("root_cause")]),
    limitations: z.tuple([z.literal("run_metadata_only")]),
  });
}

export function summarizeRun(evidence: Evidence) {
  const { category, summary, check } = outcomes[evidence.conclusion];
  const evidenceIds = ["run:" + evidence.id];
  return reportSchema(evidence).parse({
    version: 1,
    summary,
    findings: [{ category, conclusion: evidence.conclusion, evidenceIds }],
    plausibleCauses: [],
    suggestedChecks: [{ text: check, evidenceIds }],
    unknowns: ["root_cause"],
    limitations: ["run_metadata_only"],
  });
}
