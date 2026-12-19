import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { RepositoryCard } from "@/components/repositories/repository-card";
import type { RepositorySummary } from "@/types/repository";

const date = new Date("2026-12-15T08:00:00Z");

vi.mock("@/actions/repositories", () => ({ syncConnectedRepository: vi.fn() }));

function card(overrides: Partial<RepositorySummary> = {}, canSync = false) {
  const repository: RepositorySummary = {
    id: "one", name: "demo", fullName: "fixture/demo", isPrivate: true, description: null,
    createdAt: date, updatedAt: date, defaultBranch: "main", githubInstallation: { status: "ACTIVE" },
    pullRequestsSyncedAt: null, workflowRunsSyncedAt: null, lastSyncFailedAt: null, latestSync: null,
    _count: { pullRequests: 0, workflowRuns: 0 }, ...overrides,
  };
  return renderToStaticMarkup(createElement(RepositoryCard, { repository, canSync }));
}

describe("repository status card", () => {
  it("shows measured duration, cooldown and partial counts without inventing zero", () => {
    const html = card({ latestSync: {
      status: "PARTIAL", startedAt: date, createdAt: date, finishedAt: new Date(date.getTime() + 321),
      retries: 1, pullsRead: 0, runsRead: null, retryAt: date,
    } });
    for (const label of ["Partially synced", "321 ms", "1 retry", "PRs 0", "CI runs unavailable", "Retry after"]) {
      expect(html).toContain(label);
    }
  });
  it("offers sync only for authorized active connections", () => {
    expect(card({}, true)).toContain("Sync repository");
    expect(card()).not.toContain("Sync repository");
    expect(card({ githubInstallation: { status: "SUSPENDED" } }, true)).not.toContain("Sync repository");
  });
  it("distinguishes a connected repository from imported history", () => {
    expect(card()).toContain("Connected");
    expect(card().match(/Never synced/g)).toHaveLength(2);
    expect(card().match(/>—</g)).toHaveLength(2);
  });

  it("shows zero for a successful empty import and leaves the other history unknown", () => {
    const html = card({ workflowRunsSyncedAt: date });
    expect(html).toContain(">0<");
    expect(html).toContain(date.toISOString());
    expect(html).toContain(">—<");
  });

  it("keeps existing records visible without claiming a successful sync", () => {
    const html = card({ githubInstallation: null, _count: { pullRequests: 3, workflowRuns: 0 } });
    expect(html).toContain("Not linked");
    expect(html).toContain(">3<");
    expect(html).toContain("Stored locally");
  });

  it("shows a failure until both histories have recovered", () => {
    const newer = new Date(date.getTime() + 60000);
    expect(card({ lastSyncFailedAt: date, workflowRunsSyncedAt: newer })).toContain("Sync failed");
    expect(card({ lastSyncFailedAt: date, workflowRunsSyncedAt: newer, pullRequestsSyncedAt: newer }))
      .not.toContain("Sync failed");
  });
});
