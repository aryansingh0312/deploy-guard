import { expect, it, vi } from "vitest";
import { changeReadFailure, readPullChanges } from "@/lib/github/changes";
import { GitHubApiError } from "@/lib/github/client";

vi.mock("server-only", () => ({}));

const expected = { number: 4, githubId: "12", headSha: "a".repeat(40) };
const pr = { number: 4, id: 12, head: { sha: expected.headSha }, base: { sha: "b".repeat(40) },
  changed_files: 1, additions: 0, deletions: 0 };
const row = { filename: "file", status: "modified", additions: 0, deletions: 0 };

function collect(...responses: unknown[]) {
  return readPullChanges(async () => responses.shift(), expected).catch(changeReadFailure);
}

it("keeps rename and removal evidence without returning patches or inferring binary from absence", async () => {
  const detail = { ...pr, changed_files: 2, deletions: 2 };
  const result = await collect(detail, [
    { ...row, status: "renamed", previous_filename: "old", patch: "private", raw_url: "private" },
    { ...row, filename: "image.png", status: "removed", deletions: 2 },
  ], detail);
  expect(result).toMatchObject({ status: "complete", files: [
    { previousPath: "old", patchPresent: true }, { status: "removed", patchPresent: false },
  ] });
  expect(JSON.stringify(result)).not.toContain("private");
});

it("bounds pagination and reports the provider total separately", async () => {
  const detail = { ...pr, changed_files: 301 };
  const read = vi.fn(async (path: string) => path.includes("/files") ?
    Array.from({ length: 100 }, (_, i) => ({ ...row, filename: path + "-" + i })) : detail);
  const result = await readPullChanges(read, expected);
  expect(result).toMatchObject({ status: "partial", reason: "limit", totalFiles: 301 });
  expect(read).toHaveBeenCalledTimes(5);
  expect(read).toHaveBeenNthCalledWith(4, "/pulls/4/files?per_page=100&page=3");
});

it("distinguishes truncated data from zero changes", async () => {
  expect(await collect(pr, [], pr)).toMatchObject({ status: "partial", reason: "truncated" });
  const empty = { ...pr, changed_files: 0 };
  expect(await collect(empty, empty)).toMatchObject({ status: "complete", files: [] });
});

it("discards stale or mixed revisions", async () => {
  expect(await collect({ ...pr, id: 13 })).toHaveProperty("reason", "revision");
  for (const field of ["base", "head"]) {
    expect(await collect(pr, [row], { ...pr, [field]: { sha: "c".repeat(40) } }))
      .toEqual({ status: "unavailable", reason: "revision" });
  }
});

it("rejects duplicates, inconsistent totals and missing rename paths", async () => {
  expect(await collect({ ...pr, changed_files: 2 }, [row, row])).toHaveProperty("reason", "inconsistent");
  expect(await collect(pr, [{ ...row, additions: 1 }], pr)).toHaveProperty("reason", "inconsistent");
  expect(await collect(pr, [{ ...row, status: "renamed" }])).toHaveProperty("reason", "provider");
  expect(changeReadFailure(new GitHubApiError("private"))).toEqual({ status: "unavailable", reason: "provider" });
});
