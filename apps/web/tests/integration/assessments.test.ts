import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AssessmentCard } from "@/components/dashboard/assessment-card";
import { getAssessments } from "@/lib/dal/assessments";
import { assessPreRun } from "@/lib/ci/rules";
import { prisma } from "@/lib/prisma";
import { authenticateAs, createWorkspaceFixture } from "../helpers/fixtures";

async function record(repositoryId: string, number: number, churn: number | null, invalid = false) {
  const features = { schemaVersion: 1, coverage: churn === null ? "unavailable" : "partial",
    churn, ci: null, dependencies: null } as const;
  const { stage, ruleVersion, findings, severity } = assessPreRun(features);
  return prisma.featureSnapshot.create({ data: {
    repositoryId, githubRunId: String(number), workflowId: "55", headSha: "a".repeat(40),
    attempt: 1, requestDelivery: randomUUID(), cutoff: new Date(number * 1000),
    trigger: "pull_request", pullNumber: 7, filesChanged: churn === null ? null : 1, ...features,
    assessment: { create: { stage, ruleVersion, severity,
      findings: invalid ? [{ action: "unsafe stored advice" }] : findings } },
  } });
}

it("scopes list, count and options to the workspace, including supplied repository IDs", async () => {
  const a = await createWorkspaceFixture("a");
  const b = await createWorkspaceFixture("b");
  await record(a.repository.id, 1, 500);
  await record(b.repository.id, 1, 0);
  authenticateAs(a.user);
  const result = await getAssessments(a.workspace.id);
  expect(result.repositories).toEqual([{ id: a.repository.id, fullName: a.repository.fullName }]);
  expect(result.total).toBe(1);
  expect(result.items[0].report?.severity).toBe("medium");
  expect(JSON.stringify(result)).not.toContain("requestDelivery");
  expect((await getAssessments(a.workspace.id, { repository: b.repository.id })).total).toBe(0);
  await expect(getAssessments(b.workspace.id)).rejects.toThrow();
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
  expect(medium).toContain("q=4");
  expect(zero).toContain(">0</b>");
  expect(missing).toContain("—");
  expect(invalid).toContain("could not be verified");
  expect(invalid).not.toContain("unsafe stored advice");
});
