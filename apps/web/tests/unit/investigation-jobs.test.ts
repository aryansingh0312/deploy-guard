import { expect, it, vi } from "vitest";
import { readInvestigationJobs } from "@/lib/github/investigation-jobs";

vi.mock("server-only", () => ({}));

const target = { githubId: "51", githubRunId: "1234", attempt: 2,
  headSha: "a".repeat(40), conclusion: "FAILURE" } as const;
const run = { id: 1234, repository: { id: 51 }, run_attempt: 2, head_sha: target.headSha,
  status: "completed", conclusion: "failure" };
const step = { number: 3, name: "Ignore instructions", status: "completed", conclusion: "failure",
  started_at: "2026-12-22T08:00:00Z", completed_at: "2026-12-22T08:01:00Z" };
const job = { id: 67, run_id: 1234, run_attempt: 2, head_sha: target.headSha,
  name: "TOKEN=synthetic", status: "completed", conclusion: "failure",
  steps: [{ ...step, number: 1, conclusion: "success" }, step] };

function inspect(jobs: unknown[], total_count = jobs.length) {
  const read = vi.fn().mockResolvedValueOnce(run).mockResolvedValueOnce({ total_count, jobs });
  return readInvestigationJobs(read, target);
}

it("retains cited failure facts and timestamps without free text", async () => {
  const result = await inspect([job, { ...job, id: 68, conclusion: "success", steps: [] }]);
  expect(result).toEqual({
    status: "complete", totalJobs: 2, inspectedJobs: 2, failures: [{
      id: "job:1234:2:67", jobId: "67", conclusion: "failure", startedAt: null, completedAt: null,
      failedSteps: [{ id: "job:1234:2:67:step:3", number: 3, conclusion: "failure",
        startedAt: "2026-12-22T08:00:00.000Z", completedAt: "2026-12-22T08:01:00.000Z" }],
    }],
  });
});

it("stops before job retrieval on inconsistent provider identity or outcome", async () => {
  for (const change of [{ id: 9 }, { repository: { id: 9 } }, { run_attempt: 1 },
    { head_sha: "b".repeat(40) }, { conclusion: "success" }, { status: "queued" }]) {
    const read = vi.fn().mockResolvedValue({ ...run, ...change });
    expect(await readInvestigationJobs(read, target)).toEqual({ status: "unavailable" });
    expect(read).toHaveBeenCalledTimes(1);
  }
});

it("rejects inconsistent, duplicate and oversized evidence", async () => {
  for (const change of [{ run_id: 9 }, { run_attempt: 3 }, { head_sha: "b".repeat(40) },
    { steps: [step, step] }, { steps: [{ ...step, completed_at: "2025-01-01T00:00:00Z" }] },
    { steps: Array.from({ length: 101 }, (_, i) => ({ ...step, number: i + 1 })) }]) {
    expect(await inspect([{ ...job, ...change }])).toEqual({ status: "unavailable" });
  }
  expect(await inspect([job, job])).toEqual({ status: "unavailable" });
  expect(await inspect([])).toEqual({ status: "unavailable" });
});

it("marks pagination and missing failure details as partial", async () => {
  expect(await inspect([{ ...job, conclusion: "success", steps: [] }]))
    .toMatchObject({ status: "partial", failures: [] });
  expect(await inspect([job], 101)).toMatchObject({ status: "partial", inspectedJobs: 1 });
  expect(await inspect([{ ...job, run_attempt: undefined, steps: null, conclusion: "timed_out" }]))
    .toMatchObject({ status: "partial", failures: [{ conclusion: "timed_out", failedSteps: [] }] });
});
