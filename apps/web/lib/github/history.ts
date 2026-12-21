import "server-only";

import { z } from "zod";
import { WorkflowConclusion, WorkflowStatus } from "@/generated/prisma/enums";
import type { PullRequestState } from "@/generated/prisma/enums";
import { GitHubApiError } from "./client";

type Read = (path: string) => Promise<unknown>;
const id = z.int().positive();
const timestamp = z.iso.datetime({ offset: true }).transform(value => new Date(value));
const providerVersion = timestamp.nullish().transform(value => value ?? null);
const workflowStatus = z.enum(WorkflowStatus).catch("UNKNOWN");
const workflowConclusion = z.enum(WorkflowConclusion).catch("OTHER");

function normalizeWorkflow(status: string, conclusion: string | null) {
  return {
    status: workflowStatus.parse(status.toUpperCase()),
    conclusion: conclusion === null ? null : workflowConclusion.parse(conclusion.toUpperCase()),
    rawStatus: status,
    rawConclusion: conclusion,
  };
}
const branch = z.object({ ref: z.string(), sha: z.string().min(1) });
const summary = z.object({ id, number: id });
const detail = summary.extend({
  title: z.string(), state: z.enum(["open", "closed"]), merged: z.boolean(),
  user: z.object({ login: z.string() }).nullable(),
  head: branch, base: branch, created_at: timestamp, updated_at: providerVersion,
  additions: z.int().nonnegative(), deletions: z.int().nonnegative(), changed_files: z.int().nonnegative(),
});

export async function readPullRequest(read: Read, number: number, githubId: string) {
  const pr = detail.parse(await read("/pulls/" + number));
  if (String(pr.id) !== githubId || pr.number !== number) throw new GitHubApiError("Pull request changed.");
  const state: PullRequestState = pr.merged ? "MERGED" : pr.state === "open" ? "OPEN" : "CLOSED";
  return {
    githubId, number, title: pr.title, state,
    authorLogin: pr.user?.login ?? null, headBranch: pr.head.ref, baseBranch: pr.base.ref,
    headSha: pr.head.sha, additions: pr.additions, deletions: pr.deletions,
    changedFiles: pr.changed_files, openedAt: pr.created_at, githubUpdatedAt: pr.updated_at,
  };
}

export async function readPullRequests(read: Read) {
  const rows = [];
  // List responses omit change counts. Fetch details sequentially to bound API pressure.
  for (let page = 1; page <= 2; page++) {
    const items = z.array(summary).max(10).parse(await read(
      "/pulls?state=all&sort=updated&direction=desc&per_page=10&page=" + page));
    for (const item of items) {
      rows.push(await readPullRequest(read, item.number, String(item.id)));
    }
    if (items.length < 10) break;
  }
  return rows;
}

const runSchema = z.object({
  id, run_attempt: id, name: z.string().nullable(), status: z.string(),
  conclusion: z.string().nullable(), head_sha: z.string().min(1), head_branch: z.string().nullable(),
  created_at: timestamp, updated_at: providerVersion, run_started_at: timestamp.nullable().optional(),
}).transform(run => ({
  githubRunId: String(run.id), attempt: run.run_attempt, workflowName: run.name ?? "Unnamed workflow",
  ...normalizeWorkflow(run.status, run.conclusion), githubUpdatedAt: run.updated_at,
  headSha: run.head_sha, branch: run.head_branch, createdAt: run.created_at,
  // GitHub's updated_at can change after completion. Leave completion unknown.
  startedAt: run.run_started_at ?? null,
}));
const runs = z.object({ workflow_runs: z.array(runSchema).max(50) });

export async function readWorkflowAttempt(read: Read, githubId: string, attempt: number) {
  if (!/^[1-9]\d*$/.test(githubId)) throw new GitHubApiError("Invalid workflow ID.");
  const provider = await read("/actions/runs/" + githubId + "/attempts/" + attempt);
  const run = runSchema.parse(provider);
  if (run.githubRunId !== githubId || run.attempt !== attempt) throw new GitHubApiError("Workflow attempt changed.");
  return { run, provider };
}

export async function readWorkflowRuns(read: Read) {
  const rows = [];
  for (let page = 1; page <= 2; page++) {
    const { workflow_runs } = runs.parse(await read("/actions/runs?per_page=50&page=" + page));
    rows.push(...workflow_runs);
    if (workflow_runs.length < 50) break;
  }
  return rows;
}
