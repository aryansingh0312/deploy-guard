import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AssessmentCard } from "@/components/dashboard/assessment-card";
import { getAssessments } from "@/lib/dal/assessments";
import { getDependencyHistory } from "@/lib/dal/dependencies";
import { assessPreRun } from "@/lib/ci/rules";
import { reportVersion } from "@/lib/ci/saved-investigation";
import { prisma } from "@/lib/prisma";
import { getRepositories } from "@/lib/dal/repositories";
import { getPullRequests } from "@/lib/dal/pull-requests";
import { authenticateAs, createPullRequestFixture, createWorkspaceFixture } from "../helpers/fixtures";

async function record(repositoryId: string, number: number, churn: number | null, invalid = false,
  dependencies: boolean | null = null) {
  const features = { schemaVersion: 1, coverage: churn === null ? "unavailable" : "partial",
    churn, ci: null, dependencies } as const;
  const { stage, ruleVersion, findings, severity } = assessPreRun(features);
  return prisma.featureSnapshot.create({ data: {
    repositoryId, githubRunId: String(number), workflowId: "55", headSha: "a".repeat(40),
    attempt: 1, requestDelivery: randomUUID(), cutoff: new Date(number * 1000),
    trigger: "pull_request", pullNumber: 7, filesChanged: churn === null ? null : 1, ...features,
    assessment: { create: { stage, ruleVersion, severity,
      findings: invalid ? [{ action: "unsafe stored advice" }] : findings } },
  } });
}

it("paginates scoped dependency signals and opens only the selected assessment", async () => {
  const a = await createWorkspaceFixture("dependencies");
  const b = await createWorkspaceFixture("foreign-dependencies");
  const foreign = await record(b.repository.id, 1, 1, false, true);
  const changed = await record(a.repository.id, 1, 1, false, true);
  for (let n = 2; n <= 11; n++) await record(a.repository.id, n, null);
  authenticateAs(a.user);
  expect(await getDependencyHistory(a.workspace.id, { page: "2" })).toMatchObject({
    total: 11, totalPages: 2, items: [{ id: changed.id }],
  });
  expect(await getDependencyHistory(a.workspace.id, { view: "changed" })).toMatchObject({
    total: 1, items: [{ id: changed.id, dependencies: true, coverage: "partial" }],
  });
  expect(await getAssessments(a.workspace.id, { snapshot: changed.id })).toMatchObject({
    total: 1, items: [{ id: changed.id, report: { evidence: { dependencies: true } } }],
  });
  expect((await getAssessments(a.workspace.id, { snapshot: foreign.id })).total).toBe(0);
  await expect(getDependencyHistory(b.workspace.id, {})).rejects.toThrow();
});

it("scopes list, count and options to the workspace, including supplied repository IDs", async () => {
  const a = await createWorkspaceFixture("a");
  const b = await createWorkspaceFixture("b");
  await record(a.repository.id, 1, 500);
  const foreign = await record(b.repository.id, 1, 0);
  await prisma.prediction.create({ data: {
    snapshotId: foreign.id, evaluationAttempt: 1, status: "ERROR", reason: "timeout",
  } });
  authenticateAs(a.user);
  const result = await getAssessments(a.workspace.id);
  expect(result.repositories).toEqual([{ id: a.repository.id, fullName: a.repository.fullName }]);
  expect(result.total).toBe(1);
  expect(result.items[0].report?.severity).toBe("medium");
  expect(result.items[0].prediction).toBeNull();
  expect(JSON.stringify(result)).not.toContain("requestDelivery");
  expect((await getAssessments(a.workspace.id, { repository: b.repository.id })).total).toBe(0);
  await expect(getAssessments(b.workspace.id)).rejects.toThrow();
});

it("links to one authorized repository and exact PR even when numbers overlap", async () => {
  const { user, workspace, repository } = await createWorkspaceFixture("links");
  const foreign = await createWorkspaceFixture("foreign");
  authenticateAs(user);
  const other = await prisma.repository.create({ data: {
    workspaceId: workspace.id, githubId: "other", name: "other", fullName: "test/other",
    defaultBranch: "main", isPrivate: true,
  } });
  await record(repository.id, 1, 0);
  const pr = await createPullRequestFixture(repository.id, 7);
  const mention = await createPullRequestFixture(repository.id, 8);
  await prisma.pullRequest.update({ where: { id: mention.id }, data: { title: "See #7" } });
  await prisma.pullRequest.create({ data: { ...pr, id: randomUUID(), githubId: "other-7", repositoryId: other.id } });
  const [item] = (await getAssessments(workspace.id)).items;
  const html = renderToStaticMarkup(createElement(AssessmentCard, { item }));
  expect(html).toContain(`href="/dashboard/repositories?repository=${repository.id}"`);
  expect(html).toContain(`href="/dashboard/pull-requests?repository=${repository.id}&amp;q=%237"`);
  expect(await getRepositories(workspace.id, repository.id)).toMatchObject([{ id: repository.id }]);
  expect(await getRepositories(workspace.id, foreign.repository.id)).toEqual([]);
  const matches = await getPullRequests(workspace.id, { repositoryId: repository.id, search: "#7" });
  expect(matches.items).toMatchObject([{ id: pr.id }]);
  const push = renderToStaticMarkup(createElement(AssessmentCard, {
    item: { ...item, trigger: "push", pullNumber: null },
  }));
  expect(push).not.toContain("/dashboard/pull-requests");
  expect(push).toContain("/dashboard/ci-history");
});

it("displays the highest ML attempt per snapshot separately from rule evidence", async () => {
  const { user, workspace, repository } = await createWorkspaceFixture("prediction-cards");
  authenticateAs(user);
  const older = await record(repository.id, 1, 500);
  const newer = await record(repository.id, 2, 500);
  await record(repository.id, 3, 500);
  const recordedAt = new Date("2026-12-22T09:00:00Z");
  await prisma.prediction.createMany({ data: [
    { snapshotId: older.id, evaluationAttempt: 2, status: "UNAVAILABLE", reason: "no_eligible_model", recordedAt },
    { snapshotId: older.id, evaluationAttempt: 1, status: "ERROR", reason: "timeout",
      recordedAt: new Date(recordedAt.getTime() + 1000) },
    { snapshotId: newer.id, evaluationAttempt: 1, status: "ERROR", reason: "unreachable", recordedAt },
  ] });
  const result = await getAssessments(workspace.id, { severity: "medium" });
  expect(result.total).toBe(3);
  const [missing, failed, unavailable] = result.items.map(item =>
    renderToStaticMarkup(createElement(AssessmentCard, { item })));
  expect(missing).toContain("No attempt recorded");
  expect(missing).not.toContain("ML attempt");
  expect(failed).toContain("Check failed");
  expect(failed).toContain("could not be reached");
  expect(failed).toContain("Review actions");
  expect(unavailable).toContain("ML attempt 2");
  expect(unavailable).toContain(recordedAt.toISOString());
  expect(unavailable).toContain("No model is approved");
  expect(unavailable).not.toContain("timed out");
  for (const card of [missing, failed, unavailable]) {
    expect(card).toContain("Medium severity");
    expect(card).toContain("ML prediction");
  }
  expect(result.items.map(item => item.prediction)).toEqual([
    null,
    { attempt: 1, recordedAt, label: "Check failed", message: "The prediction service could not be reached." },
    { attempt: 2, recordedAt, label: "Unavailable", message: "No model is approved for live predictions." },
  ]);
});

it("matches outcomes by workspace, repository, run, attempt and revision without changing risk", async () => {
  const { user, workspace, repository } = await createWorkspaceFixture("outcomes");
  const foreign = await createWorkspaceFixture("other-outcomes");
  authenticateAs(user);
  for (let i = 1; i <= 5; i++) await record(repository.id, i, 500);
  const before = await getAssessments(workspace.id);
  const run = { repositoryId: repository.id, githubRunId: "1", headSha: "a".repeat(40),
    workflowName: "Build", status: "COMPLETED", conclusion: "FAILURE" } as const;
  await prisma.workflowRun.createMany({ data: [
    { ...run, repositoryId: foreign.repository.id },
    { ...run, attempt: 2 },
    { ...run, headSha: "b".repeat(40) },
    { ...run, githubRunId: "2", conclusion: "SUCCESS" },
    { ...run, githubRunId: "3", status: "IN_PROGRESS", conclusion: null },
    { ...run, githubRunId: "4", conclusion: null },
    { ...run, githubRunId: "5", conclusion: "TIMED_OUT" },
  ] });
  const { items } = await getAssessments(workspace.id);
  expect(items.map(i => i.report)).toEqual(before.items.map(i => i.report));
  const [timeout, unknown, active, success, missing] = items.map(item =>
    renderToStaticMarkup(createElement(AssessmentCard, { item })));
  expect(missing).toContain("No matching attempt recorded");
  expect(success).toContain("Success");
  expect(success).toContain("Not applicable");
  expect(active).toContain("Awaiting completion");
  expect(unknown).toContain("Outcome unavailable");
  for (const html of [unknown, active, success, missing]) expect(html).not.toContain("/dashboard/investigator");
  expect(timeout).toContain("Timed out");
  expect(timeout).toContain("Not started");
  expect(timeout).toContain(`/dashboard/investigator?repositoryId=${repository.id}&amp;githubRunId=5&amp;attempt=1`);
  expect(await prisma.investigation.count()).toBe(0);
});

it("shows only current investigation metadata and distinguishes expired claims", async () => {
  const { user, workspace, repository } = await createWorkspaceFixture("reports");
  authenticateAs(user);
  await record(repository.id, 1, 0);
  const run = await prisma.workflowRun.create({ data: {
    repositoryId: repository.id, githubRunId: "1", headSha: "a".repeat(40),
    workflowName: "Build", status: "COMPLETED", conclusion: "FAILURE",
  } });
  const key = { workflowRunId: run.id, version: reportVersion };
  await prisma.investigation.create({ data: { ...key, version: reportVersion - 1,
    status: "FAILED", finishedAt: new Date() } });
  const read = async () => (await getAssessments(workspace.id)).items[0].workflow;
  expect((await read())?.investigation).toBe("Not started");
  for (const [status, expiresAt, label] of [
    ["RUNNING", new Date(Date.now() + 60000), "Running"],
    ["RUNNING", new Date(0), "Expired"],
    ["FAILED", null, "Failed"],
    ["LIMITED", null, "Limited report saved"],
  ] as const) {
    const data = { status, expiresAt, claimId: expiresAt ? randomUUID() : null,
      finishedAt: expiresAt ? null : new Date(),
      ...(status === "LIMITED" && { evidence: {}, report: { version: reportVersion, marker: "private" },
        providerStatus: "fallback", fallbackReason: "disabled" }) };
    await prisma.investigation.upsert({ where: { workflowRunId_version: key },
      create: { ...key, ...data }, update: data });
    expect(await read()).toEqual({ status: "COMPLETED", conclusion: "FAILURE", investigation: label });
  }
});

it("filters evidence coverage before counting and paginating assessments", async () => {
  const { user, workspace, repository } = await createWorkspaceFixture("coverage");
  authenticateAs(user);
  for (let n = 1; n <= 6; n++) await record(repository.id, n, 0);
  await record(repository.id, 7, null);
  const filters = { repository: repository.id, coverage: "partial", severity: "unknown" };
  expect(await getAssessments(workspace.id, { ...filters, page: "2" })).toMatchObject({
    total: 6, totalPages: 2, items: [{ githubRunId: "1" }],
  });
  expect(await getAssessments(workspace.id, { coverage: "unavailable" })).toMatchObject({
    total: 1, items: [{ githubRunId: "7" }],
  });
  expect((await getAssessments(workspace.id, { coverage: "invalid" })).total).toBe(7);
});

it("orders and paginates matching severity, clamping oversized pages", async () => {
  const { user, workspace, repository } = await createWorkspaceFixture("filters");
  authenticateAs(user);
  for (let n = 1; n <= 7; n++) await record(repository.id, n, n === 7 ? 500 : 0);
  const filters = { severity: "unknown", repository: repository.id };
  const first = await getAssessments(workspace.id, filters);
  expect(first.items.map(row => row.githubRunId)).toEqual(["6", "5", "4", "3", "2"]);
  expect(await getAssessments(workspace.id, { ...filters, page: "999" }))
    .toMatchObject({ total: 6, totalPages: 2, page: 2, items: [{ githubRunId: "1" }] });
  expect((await getAssessments(workspace.id, { severity: "bogus", page: "-2" })).total).toBe(7);
});

it("renders verified actions, measured zero and missing counts while withholding invalid JSON", async () => {
  const { user, workspace, repository } = await createWorkspaceFixture("cards");
  authenticateAs(user);
  await record(repository.id, 1, 500, true);
  await record(repository.id, 2, null);
  await record(repository.id, 3, 0);
  await record(repository.id, 4, 500);
  const { items } = await getAssessments(workspace.id);
  const [medium, zero, missing, invalid] = items.map(item =>
    renderToStaticMarkup(createElement(AssessmentCard, { item })));
  expect(medium).toContain("Medium severity");
  expect(medium).toContain("Review the change in smaller sections");
  expect(medium).toContain("PR #7");
  expect(medium).toContain(`repository=${repository.id}&amp;run=4&amp;attempt=1`);
  expect(zero).toContain(">0</b>");
  expect(missing).toContain("—");
  expect(invalid).toContain("could not be verified");
  expect(invalid).not.toContain("unsafe stored advice");
});
