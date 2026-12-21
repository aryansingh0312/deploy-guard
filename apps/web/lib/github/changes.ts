import "server-only";

import { z } from "zod";
import { GitHubApiError } from "./client";

const sha = z.string().regex(/^[0-9a-f]{40}$/);
const count = z.int().nonnegative();
const revision = z.object({
  id: z.int().positive(), number: z.int().positive(),
  base: z.object({ sha }), head: z.object({ sha }),
  changed_files: count, additions: count, deletions: count,
});
const path = z.string().min(1).max(4096);
const file = z.object({
  filename: path, previous_filename: path.optional(),
  status: z.enum(["added", "modified", "removed", "renamed", "copied", "changed", "unchanged"]),
  additions: count, deletions: count,
  patch: z.string().nullish(),
}).refine(row => row.status !== "renamed" || !!row.previous_filename)
  .transform(row => ({
    path: row.filename, previousPath: row.previous_filename ?? null,
    status: row.status, additions: row.additions, deletions: row.deletions,
    // GitHub can omit patches for binary or oversized files.
    patchPresent: !!row.patch,
  }));

const pageSize = 100;
const limit = 300;
type Expected = { number: number; githubId: string; headSha: string };

export async function readPullChanges(read: (path: string) => Promise<unknown>, expected: Expected) {
  const url = "/pulls/" + z.int().positive().parse(expected.number);
  const before = revision.parse(await read(url));
  if (before.number !== expected.number || String(before.id) !== expected.githubId ||
      before.head.sha !== expected.headSha) {
    return { status: "unavailable", reason: "revision" } as const;
  }
  const files: z.output<typeof file>[] = [];
  const seen = new Set<string>();
  const target = Math.min(limit, before.changed_files);
  for (let page = 1; files.length < target; page++) {
    const rows = z.array(file).max(pageSize).parse(await read(
      url + "/files?per_page=" + pageSize + "&page=" + page));
    for (const row of rows) {
      if (seen.has(row.path) || files.length >= target) {
        return { status: "unavailable", reason: "inconsistent" } as const;
      }
      seen.add(row.path);
      files.push(row);
    }
    if (rows.length < pageSize) break;
  }

  // The files endpoint follows a mutable PR, so discard mixed revisions.
  const after = revision.parse(await read(url));
  if (after.id !== before.id || after.number !== before.number ||
      after.base.sha !== before.base.sha || after.head.sha !== before.head.sha ||
      after.changed_files !== before.changed_files || after.additions !== before.additions ||
      after.deletions !== before.deletions) {
    return { status: "unavailable", reason: "revision" } as const;
  }
  const complete = files.length === before.changed_files;
  const additions = files.reduce((sum, row) => sum + row.additions, 0);
  const deletions = files.reduce((sum, row) => sum + row.deletions, 0);
  if (additions > before.additions || deletions > before.deletions ||
      (complete && (additions !== before.additions || deletions !== before.deletions))) {
    return { status: "unavailable", reason: "inconsistent" } as const;
  }
  const evidence = {
    baseSha: before.base.sha, headSha: before.head.sha, observedAt: new Date(),
    totalFiles: before.changed_files, additions: before.additions, deletions: before.deletions, files,
  };
  if (complete) return { status: "complete", ...evidence } as const;
  return { status: "partial", reason: files.length < target ? "truncated" : "limit", ...evidence } as const;
}

export function changeReadFailure(error: unknown) {
  if (error instanceof GitHubApiError || error instanceof z.ZodError) {
    return { status: "unavailable", reason: "provider" } as const;
  }
  throw error;
}
