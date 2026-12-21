import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CIActivityChart } from "@/components/dashboard/ci-activity-chart";
import { HistoryCoverage, RecentGitHubActivity } from "@/components/dashboard/github-activity";
import { OverviewStats } from "@/components/dashboard/overview-stats";
import { PullRequestTable } from "@/components/pull-requests/pull-request-table";
import { WorkflowTable } from "@/components/ci-history/workflow-table";
import type { DashboardStats } from "@/types/dashboard";

const date = new Date("2026-12-21T10:00:00Z");
const stats: DashboardStats = {
  repositories: 2, connected: 1, prImports: 0, ciImports: 1, lastPrSync: null,
  lastCiSync: date, lastWebhook: null, successful: 1, failed: 1, withConclusion: 3,
  prIncomplete: true, ciIncomplete: true, openPullRequests: null, workflowRuns: 4, ciSuccessRate: 33.3,
};

it("shows observed coverage, counts and a denominator without inventing missing timestamps", () => {
  const cards = renderToStaticMarkup(createElement(OverviewStats, { stats }));
  const coverage = renderToStaticMarkup(createElement(HistoryCoverage, { stats }));
  expect(cards).toContain("1 of 3 recorded outcomes passed");
  expect(cards).toContain("1 failed");
  expect(cards).toContain("—");
  expect(coverage).toContain("1/2 synced");
  expect(coverage.match(/None recorded/g)).toHaveLength(2);
  expect(coverage).toContain(date.toISOString());
});

it("links recent PRs and runs to repository-scoped filters", () => {
  const repository = { id: "repo", name: "demo", fullName: "fixture/demo" };
  const html = renderToStaticMarkup(createElement(RecentGitHubActivity, {
    pulls: [{ repository, id: "pr", number: 7, title: "Example", state: "OPEN", headBranch: "feat",
      baseBranch: "main", headSha: "abc", additions: 0, deletions: 0, changedFiles: 0,
      openedAt: date, updatedAt: date, authorLogin: null }],
    runs: [{ repository, id: "run", workflowName: "Smoke", githubRunId: "123", attempt: 2,
      branch: null, headSha: "abc", status: "COMPLETED", conclusion: "SUCCESS",
      startedAt: date, createdAt: date, completedAt: null }],
  }));
  expect(html).toContain("/dashboard/pull-requests?repository=repo&amp;q=%237");
  expect(html).toContain("/dashboard/ci-history?repository=repo&amp;q=123");
  expect(html).toContain("Attempt 2");
});

it("distinguishes an empty filtered table from missing history", () => {
  const prs = renderToStaticMarkup(createElement(PullRequestTable, { pullRequests: [], filtered: true, total: 0 }));
  const ci = renderToStaticMarkup(createElement(WorkflowTable, { runs: [], filtered: false, total: 0 }));
  expect(prs).toContain("No matching pull requests");
  expect(ci).toContain("No workflow attempts recorded");
});

it("provides daily chart counts as text and describes an empty window", () => {
  const data = [{ date: "2026-12-21", passed: 2, failed: 1, other: 0 }];
  expect(renderToStaticMarkup(createElement(CIActivityChart, { data }))).toContain("<td>2</td><td>1</td><td>0</td>");
  expect(renderToStaticMarkup(createElement(CIActivityChart, { data: [] }))).toContain("seven-day window");
});
