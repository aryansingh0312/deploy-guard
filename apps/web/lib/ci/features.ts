import "server-only";

import type { collectPullChanges } from "@/lib/services/pull-changes.service";

type Scope = { workspaceId: string; repositoryId: string; workflowId: string };
type Run = Scope & { githubRunId: string };
type Revision = { baseSha: string; headSha: string };
type Changes = Awaited<ReturnType<typeof collectPullChanges>>;
type FileChanges = Exclude<Changes, { status: "unavailable" }>;
type RecordedChanges = Revision & {
  status: "complete" | "partial";
  totalFiles: number; additions: number; deletions: number; observedAt: Date;
  flags: ReturnType<typeof classifyFiles>;
};

// Internal input only. The authorized caller must verify the run-to-PR association.
export type FeatureInput = {
  target: Run & { cutoff: Date; revision: Revision | null };
  change: (Run & { visibleAt: Date | null; data: Changes | RecordedChanges }) | null;
  history: readonly (Run & {
    attempt: number;
    finalizedAt: Date | null;
    visibleAt: Date | null;
    conclusion: string | null;
  })[] | null;
};

function sameScope(a: Scope, b: Scope) {
  return a.workspaceId === b.workspaceId && a.repositoryId === b.repositoryId &&
    a.workflowId === b.workflowId;
}

const categories = {
  tests: /(^|\/)(tests?|__tests__|specs?)\/|(^|\/)test_[^/]+\.py$|[._](test|spec)\.[^/]+$/i,
  ci: /^\.github\/workflows\/[^/]+\.ya?ml$/,
  config: /(^|\/)(tsconfig(?:\.[^/]+)?\.json|[^/]+\.config\.[^/]+|Dockerfile|compose\.ya?ml|\.npmrc)$/i,
};

export function dependencyKind(path: string) {
  const name = path.slice(path.lastIndexOf("/") + 1);
  if (["package.json", "requirements.txt", "pyproject.toml", "go.mod", "Cargo.toml"].includes(name)) {
    return "Manifest";
  }
  if (["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "poetry.lock", "go.sum", "Cargo.lock"].includes(name)) {
    return name === "go.sum" ? "Checksums" : "Lockfile";
  }
  return null;
}

export function classifyFiles(data: FileChanges) {
  const touched = (pattern: RegExp | typeof dependencyKind) => {
    const matches = (path: string) => typeof pattern === "function" ? pattern(path) : pattern.test(path);
    const found = data.files.some(file => matches(file.path) ||
      (file.status === "renamed" && file.previousPath !== null && matches(file.previousPath)));
    return found ? true : data.status === "complete" ? false : null;
  };
  return {
    tests: touched(categories.tests), ci: touched(categories.ci),
    config: touched(categories.config), dependencies: touched(dependencyKind),
  };
}

function changeFeatures({ target, change }: FeatureInput) {
  const missing = {
    coverage: "unavailable", filesChanged: null, additions: null, deletions: null, churn: null,
    tests: null, ci: null, config: null, dependencies: null,
  } as const;
  if (!change || !target.revision || !sameScope(change, target) ||
      change.githubRunId !== target.githubRunId || !change.visibleAt) return missing;
  const { data, visibleAt } = change;
  if (data.status === "unavailable" || data.baseSha !== target.revision.baseSha ||
      data.headSha !== target.revision.headSha ||
      !(data.observedAt <= visibleAt && visibleAt < target.cutoff)) return missing;

  const churn = data.additions + data.deletions;
  return {
    coverage: data.status, filesChanged: data.totalFiles,
    additions: data.additions, deletions: data.deletions,
    churn: Number.isSafeInteger(churn) ? churn : null,
    ...("flags" in data ? data.flags : classifyFiles(data)),
  };
}

function historyFeatures({ target, history }: FeatureInput) {
  if (history === null) return { priorRuns: null, failureRate: null };
  // A conflicting duplicate disqualifies the run regardless of input order.
  const outcomes = new Map<string, string | null>();
  for (const run of history) {
    if (!sameScope(run, target) || run.githubRunId === target.githubRunId || run.attempt !== 1 ||
        !run.finalizedAt || !run.visibleAt ||
        !(run.finalizedAt <= run.visibleAt && run.visibleAt < target.cutoff)) continue;
    const previous = outcomes.get(run.githubRunId);
    outcomes.set(run.githubRunId, previous === undefined || previous === run.conclusion
      ? run.conclusion : null);
  }
  let priorRuns = 0;
  let failures = 0;
  for (const outcome of outcomes.values()) {
    if (outcome !== "SUCCESS" && outcome !== "FAILURE") continue;
    priorRuns++;
    if (outcome === "FAILURE") failures++;
  }
  return { priorRuns, failureRate: priorRuns ? failures / priorRuns : null };
}

export function extractFeatures(input: FeatureInput) {
  if (!Number.isFinite(input.target.cutoff.getTime())) throw new RangeError("Invalid observation cutoff");
  return { schemaVersion: 1, ...changeFeatures(input), ...historyFeatures(input) } as const;
}
