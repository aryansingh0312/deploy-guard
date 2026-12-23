import "server-only";

import { z } from "zod";

const id = z.int().positive().transform(String);
const sha = z.string().regex(/^[0-9a-f]{40}$/);
const timestamp = z.iso.datetime({ offset: true }).nullish().transform(value =>
  value ? new Date(value).toISOString() : null);
const completed = z.object({
  status: z.literal("completed"),
  conclusion: z.string().min(1).max(40),
  started_at: timestamp,
  completed_at: timestamp,
});
const step = completed.extend({ number: z.int().positive() });
const job = completed.extend({
  id, run_id: id, head_sha: sha, run_attempt: z.int().positive().optional(),
  steps: z.array(step).max(100).nullish(),
});
const page = z.object({
  total_count: z.int().nonnegative(),
  jobs: z.array(job).max(100),
});
const attempt = z.object({
  repository: z.object({ id }), id, run_attempt: z.int().positive(), head_sha: sha,
  status: z.literal("completed"), conclusion: z.enum(["failure", "timed_out"]),
});

type Target = {
  githubId: string; githubRunId: string; attempt: number; headSha: string;
  conclusion: "FAILURE" | "TIMED_OUT";
};
type Read = (path: string, maxBytes: number) => Promise<unknown>;

function failure(item: z.output<typeof completed>) {
  if (item.conclusion !== "failure" && item.conclusion !== "timed_out") return null;
  return { conclusion: item.conclusion, startedAt: item.started_at, completedAt: item.completed_at };
}

function ordered(item: z.output<typeof completed>) {
  return !item.started_at || !item.completed_at || item.started_at <= item.completed_at;
}

// The attempt-specific endpoint scopes jobs even when run_attempt is omitted.
// Only failure facts leave this adapter. Names and provider URLs are untrusted.
export async function readInvestigationJobs(read: Read, target: Target) {
  const unavailable = { status: "unavailable" } as const;
  if (!/^[1-9][0-9]{0,19}$/.test(target.githubRunId) ||
      !Number.isSafeInteger(target.attempt) || target.attempt < 1) return unavailable;
  const path = "/actions/runs/" + target.githubRunId + "/attempts/" + target.attempt;
  const run = attempt.safeParse(await read(path, 256 * 1024)).data;
  if (!run || run.id !== target.githubRunId || run.repository.id !== target.githubId ||
      run.run_attempt !== target.attempt || run.head_sha !== target.headSha ||
      run.conclusion.toUpperCase() !== target.conclusion) return unavailable;

  const result = page.safeParse(await read(path + "/jobs?per_page=100", 1024 * 1024)).data;
  if (!result || !result.jobs.length || result.jobs.length > result.total_count ||
      new Set(result.jobs.map(item => item.id)).size !== result.jobs.length) return unavailable;

  let partial = result.jobs.length !== result.total_count;
  const failures = [];
  for (const item of result.jobs) {
    if (item.run_id !== run.id || item.head_sha !== run.head_sha || !ordered(item) ||
        (item.run_attempt !== undefined && item.run_attempt !== run.run_attempt)) return unavailable;
    const steps = item.steps ?? [];
    if (new Set(steps.map(s => s.number)).size !== steps.length || !steps.every(ordered)) return unavailable;
    const outcome = failure(item);
    if (!outcome) continue;
    const evidenceId = `job:${run.id}:${run.run_attempt}:${item.id}`;
    const failedSteps = steps.flatMap(s => {
      const fact = failure(s);
      return fact ? [{ id: evidenceId + ":step:" + s.number, number: s.number, ...fact }] : [];
    });
    if (!failedSteps.length) partial = true;
    failures.push({ id: evidenceId, jobId: item.id, ...outcome, failedSteps });
  }
  return {
    status: partial || !failures.length ? "partial" as const : "complete" as const,
    totalJobs: result.total_count, inspectedJobs: result.jobs.length, failures,
  };
}
