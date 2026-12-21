import "server-only";

import { z } from "zod";

const id = z.int().positive().transform(String);
const timestamp = z.iso.datetime({ offset: true }).transform(value => Date.parse(value));
const runSchema = z.object({
  repository: z.object({ id, private: z.literal(false) }),
  id, workflow_id: id, run_attempt: z.literal(1), event: z.enum(["push", "pull_request"]),
  head_sha: z.string().regex(/^[a-f0-9]{40}$/), status: z.literal("completed"),
  run_started_at: timestamp,
});
const jobPage = z.object({
  total_count: z.int().min(1).max(100),
  jobs: z.array(z.object({
    id, run_id: id, run_attempt: z.literal(1), head_sha: z.string(),
    status: z.literal("completed"), started_at: timestamp,
    steps: z.array(z.object({ started_at: timestamp.nullish() })).optional(),
  })).min(1).max(100),
});

type Observation = {
  githubId: string; githubRunId: string; workflowId: string; headSha: string;
  trigger: string; cutoff: Date; prReceipt: Date | null;
};

// Diagnostics only. No provider response enters the feature or label pipeline.
export function measureTiming(observation: Observation, attempt: unknown, page: unknown) {
  const run = runSchema.safeParse(attempt).data;
  const result = jobPage.safeParse(page).data;
  if (!run || !result || run.repository.id !== observation.githubId ||
      run.id !== observation.githubRunId || run.workflow_id !== observation.workflowId ||
      run.head_sha !== observation.headSha || run.event !== observation.trigger ||
      result.total_count !== result.jobs.length ||
      new Set(result.jobs.map(job => job.id)).size !== result.total_count) return null;

  let firstJob = Infinity;
  let firstStep = Infinity;
  let completeSteps = true;
  for (const job of result.jobs) {
    if (job.run_id !== run.id || job.head_sha !== run.head_sha || job.started_at < run.run_started_at) return null;
    firstJob = Math.min(firstJob, job.started_at);
    const starts = job.steps?.flatMap(step => step.started_at == null ? [] : [step.started_at]) ?? [];
    if (!starts.length) completeSteps = false;
    for (const start of starts) {
      if (start < job.started_at) return null;
      firstStep = Math.min(firstStep, start);
    }
  }

  const cutoff = observation.cutoff.getTime();
  if (!Number.isFinite(cutoff)) return null;
  const prior = observation.prReceipt?.getTime();
  const pr = run.event === "pull_request" && prior !== undefined && prior < cutoff ? prior : null;
  return {
    requestToRunMs: run.run_started_at - cutoff,
    requestToJobMs: firstJob - cutoff,
    requestToStepMs: completeSteps ? firstStep - cutoff : null,
    prToRequestMs: pr === null ? null : cutoff - pr,
    prToRunMs: pr === null ? null : run.run_started_at - pr,
    prToJobMs: pr === null ? null : firstJob - pr,
  };
}
