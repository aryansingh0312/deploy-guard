import { expect, it, vi } from "vitest";
import { extractFeatures, type FeatureInput } from "@/lib/ci/features";
import { readPullChanges } from "@/lib/github/changes";

vi.mock("server-only", () => ({}));

const run = { workspaceId: "w", repositoryId: "r", workflowId: "1", githubRunId: "2" };
const revision = { baseSha: "b".repeat(40), headSha: "a".repeat(40) };
const cutoff = new Date(3000);
const visibleAt = new Date(2000);
const target = { ...run, revision, cutoff };
const prior = { ...run, githubRunId: "1", attempt: 1, visibleAt,
  finalizedAt: new Date(1000), conclusion: "FAILURE" };
const data = { ...revision, observedAt: new Date(1000), totalFiles: 1, additions: 4, deletions: 2,
  status: "complete", files: [{ path: "src/app.ts", previousPath: null, status: "modified",
    additions: 4, deletions: 2, patchPresent: true } as const] } as const;
const change = { ...run, visibleAt, data: { ...data, files: [...data.files] } };
const input: FeatureInput = { target, change, history: [prior] };

it("pins the v1 schema and distinguishes measured absence from missing evidence", () => {
  expect(extractFeatures(input)).toEqual({
    schemaVersion: 1, coverage: "complete", filesChanged: 1, additions: 4, deletions: 2,
    churn: 6, tests: false, ci: false, config: false, dependencies: false,
    priorRuns: 1, failureRate: 1,
  });
  expect(extractFeatures({ target, change: null, history: null })).toEqual({
    schemaVersion: 1, coverage: "unavailable", filesChanged: null, additions: null,
    deletions: null, churn: null, tests: null, ci: null, config: null,
    dependencies: null, priorRuns: null, failureRate: null,
  });
});

it("uses L2 output and sees both sides of renames and deleted paths", async () => {
  const detail = { number: 1, id: 1, base: { sha: revision.baseSha }, head: { sha: revision.headSha },
    changed_files: 3, additions: 0, deletions: 0 };
  const files = [
    { filename: "apps/a.test.ts", previous_filename: ".github/workflows/check.yml", status: "renamed" },
    { filename: "apps/package.json", status: "removed" },
    { filename: "next.config.ts", status: "modified" },
  ].map(file => ({ ...file, additions: 0, deletions: 0 }));
  const result = await readPullChanges(async path => path.includes("/files") ? files : detail,
    { number: 1, githubId: "1", headSha: revision.headSha });
  if (result.status !== "complete") throw new Error("Expected complete evidence");
  const features = extractFeatures({ ...input,
    change: { ...change, data: { ...result, observedAt: new Date(1000) } } });
  expect(features).toMatchObject({ tests: true, ci: true, dependencies: true, config: true, churn: 0 });
});

it("keeps whole PR totals and positive matches when a page is missing", () => {
  const partial = { ...change.data, totalFiles: 20, additions: 50,
    files: [{ ...data.files[0], path: "tests/a.ts" }] };
  expect(extractFeatures({ ...input, change: { ...change,
    data: { ...partial, status: "partial", reason: "limit" } } })).toMatchObject({
    coverage: "partial", filesChanged: 20, churn: 52, tests: true, ci: null, dependencies: null,
  });
});

it("requires known matching revisions, scope and pre-cutoff visibility", () => {
  for (const override of [{ visibleAt: cutoff }, { visibleAt: null }, { visibleAt: new Date(0) },
    { workspaceId: "other" }, { repositoryId: "other" }, { workflowId: "other" }, { githubRunId: "other" },
    { data: { ...change.data, headSha: "other" } }, { data: { ...change.data, baseSha: "other" } }]) {
    expect(extractFeatures({ ...input, change: { ...change, ...override } }).churn).toBeNull();
  }
  expect(extractFeatures({ ...input, target: { ...target, revision: null } }).churn).toBeNull();
  expect(() => extractFeatures({ ...input, target: { ...target, cutoff: new Date(NaN) } })).toThrow();
});

it("excludes target, reruns, foreign, late, uncertain and nonbinary results", () => {
  const excluded = [{ githubRunId: run.githubRunId }, { attempt: 2 }, { workflowId: "other" },
    { repositoryId: "other" }, { workspaceId: "other" }, { finalizedAt: null }, { visibleAt: null },
    { visibleAt: cutoff }, { visibleAt: new Date(4000) }, { finalizedAt: cutoff },
    { conclusion: "TIMED_OUT" }, { conclusion: null }];
  for (const override of excluded) {
    expect(extractFeatures({ ...input, history: [{ ...prior, ...override }] }))
      .toMatchObject({ priorRuns: 0, failureRate: null });
  }
});

it("deduplicates first attempts and drops conflicting outcomes independent of ordering", () => {
  const success = { ...prior, githubRunId: "3", conclusion: "SUCCESS" };
  const history = [prior, prior, success, { ...prior, githubRunId: "4" }, { ...success, githubRunId: "4" }];
  const features = extractFeatures({ ...input, history });
  expect(features).toMatchObject({ priorRuns: 2, failureRate: 0.5 });
  expect(extractFeatures({ ...input, history: history.reverse() })).toEqual(features);
});
