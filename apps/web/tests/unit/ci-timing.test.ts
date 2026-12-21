import { expect, it, vi } from "vitest";
import { measureTiming } from "@/lib/ci/timing";

vi.mock("server-only", () => ({}));

const sha = "a".repeat(40);
const at = (ms: number) => new Date(ms).toISOString();
const observation = {
  githubId: "1", githubRunId: "2", workflowId: "3", trigger: "pull_request",
  headSha: sha, cutoff: new Date(3500), prReceipt: new Date(1000),
};
const run = { id: 2, repository: { id: 1, private: false }, event: "pull_request", workflow_id: 3,
  run_attempt: 1, head_sha: sha, status: "completed", run_started_at: at(2000) };
const job = { id: 4, run_id: 2, run_attempt: 1, head_sha: sha, status: "completed",
  started_at: at(4000), steps: [{ started_at: at(5000) }] };
const page = { total_count: 1, jobs: [job] };

it("separates run, earliest job and earliest recorded step across unordered jobs", () => {
  const other = { ...job, id: 5, started_at: at(4500), steps: [{ started_at: at(4800) }] };
  expect(measureTiming(observation, run, { total_count: 2, jobs: [other, job] })).toEqual({
    requestToRunMs: -1500, requestToJobMs: 500, requestToStepMs: 1300,
    prToRequestMs: 2500, prToRunMs: 1000, prToJobMs: 3000,
  });
});

it("keeps ties at zero, missing steps unknown and late PR events out", () => {
  const result = measureTiming({ ...observation, cutoff: new Date(4000), prReceipt: new Date(4000) },
    run, { total_count: 1, jobs: [{ ...job, steps: [] }] });
  expect(result).toMatchObject({ requestToJobMs: 0, requestToStepMs: null, prToRunMs: null, prToJobMs: null });
  expect(measureTiming({ ...observation, trigger: "push" }, { ...run, event: "push" }, page)?.prToJobMs).toBeNull();
});

it("rejects a mismatched attempt, trigger, workflow, repository, commit or unfinished run", () => {
  for (const change of [{ id: 99 }, { run_attempt: 2 }, { event: "push" }, { workflow_id: 4 },
    { repository: { id: 9, private: false } }, { repository: { id: 1, private: true } },
    { head_sha: "b".repeat(40) }, { status: "queued" }, { run_started_at: null }]) {
    expect(measureTiming(observation, { ...run, ...change }, page)).toBeNull();
  }
});

it("rejects truncated or duplicate jobs, wrong identities and inconsistent timestamps", () => {
  for (const bad of [{ total_count: 0, jobs: [] }, { ...page, total_count: 2 },
    { total_count: 2, jobs: [job, job] }]) {
    expect(measureTiming(observation, run, bad)).toBeNull();
  }
  for (const change of [{ head_sha: "other" }, { run_id: 3 }, { run_attempt: 2 },
    { started_at: null }, { started_at: at(1900) }, { steps: [{ started_at: at(3900) }] }]) {
    expect(measureTiming(observation, run, { total_count: 1, jobs: [{ ...job, ...change }] })).toBeNull();
  }
});
