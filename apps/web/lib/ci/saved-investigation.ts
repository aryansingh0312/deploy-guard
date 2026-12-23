import "server-only";

import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { analyzeFailure } from "./failure-analysis";
import type { investigationInput } from "./investigation";

export const reportVersion = 2;
const time = z.iso.datetime().nullable();
const outcome = {
  startedAt: time, completedAt: time, conclusion: z.enum(["failure", "timed_out"]),
};
const jobId = /^job:[1-9]\d{0,19}:[1-9]\d{0,9}:[1-9]\d{0,19}$/;
const failedStep = z.strictObject({
  ...outcome, number: z.int().positive(), id: z.string().max(100),
});
const failedJob = z.strictObject({
  ...outcome, id: z.string().regex(jobId), jobId: z.string().regex(/^[1-9]\d{0,19}$/),
  failedSteps: z.array(failedStep).max(100),
});
const missing = z.strictObject({ status: z.literal("unavailable") });

// Use the same closed evidence projection on both sides of the JSONB boundary.
export const savedEvidence = z.strictObject({
  evidence: z.tuple([z.strictObject({
    source: z.literal("workflow_run"), id: z.string().max(100),
    startedAt: time, completedAt: time, conclusion: z.enum(["FAILURE", "TIMED_OUT"]),
  })]),
  jobs: z.union([missing, z.strictObject({
    status: z.enum(["complete", "partial"]), inspectedJobs: z.int().min(1).max(100),
    totalJobs: z.int().positive(), failures: z.array(failedJob).max(100),
  })]),
  log: z.union([missing, z.strictObject({
    status: z.enum(["scanned", "partial"]), jobEvidenceId: z.string().regex(jobId),
    signals: z.array(z.strictObject({
      code: z.enum(["typescript_error", "failed_tests", "dependency_resolution", "permission_denied", "process_exit"]),
      line: z.int().min(1).max(10000), id: z.string().max(100),
    })).max(12),
  })]),
});

export function verifyInvestigation(
  selection: z.infer<typeof investigationInput>,
  run: { id: string; conclusion: string | null },
  value: unknown,
  candidate: unknown,
) {
  const parsed = savedEvidence.safeParse(value);
  if (!parsed.success) return null;
  const { evidence, jobs } = parsed.data;
  if (evidence[0].id !== "run:" + run.id || evidence[0].conclusion !== run.conclusion) return null;
  if (jobs.status !== "unavailable" && (jobs.inspectedJobs > jobs.totalJobs ||
      jobs.failures.length > jobs.inspectedJobs)) return null;
  try {
    const report = analyzeFailure({ selection, ...parsed.data });
    if (report.version !== reportVersion || !isDeepStrictEqual(report, candidate)) return null;
    return { report, facts: parsed.data };
  } catch {
    // Inconsistent references must never reach a renderer.
    return null;
  }
}
