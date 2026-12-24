import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getModelAnalytics } from "@/lib/dal/model-analytics";
import { OfflineBenchmark, PredictionHistory, WorkspaceMetrics } from "@/components/dashboard/model-analytics";
import { expect, it } from "vitest";
import { getLatestPrediction, recordPrediction } from "@/lib/dal/predictions";
import { prisma } from "@/lib/prisma";
import { authenticateAs, createWorkspaceFixture } from "../helpers/fixtures";

const unavailable = {
  ok: true, data: { apiVersion: 1, status: "unavailable", reason: "no_eligible_model" },
} as const;
const timeout = { ok: false, status: "unavailable", reason: "timeout" } as const;

async function fixture(label: string) {
  const { workspace, repository, user } = await createWorkspaceFixture(label);
  const snapshot = await prisma.featureSnapshot.create({ data: {
    repositoryId: repository.id, githubRunId: "123", workflowId: "55", attempt: 1,
    requestDelivery: randomUUID(), trigger: "push", headSha: "a".repeat(40),
    schemaVersion: 1, cutoff: new Date(), coverage: "unavailable",
  } });
  authenticateAs(user);
  return { workspaceId: workspace.id, repository, user, snapshot };
}

it("separates undefined coverage and offline measurements from workspace results", async () => {
  const { user, workspace } = await createWorkspaceFixture("empty-analytics");
  authenticateAs(user);
  const data = await getModelAnalytics(workspace.id, {});
  expect(data).toMatchObject({ coverage: null, counts: { total: 0, pairs: 0 }, items: [] });
  expect(renderToStaticMarkup(createElement(WorkspaceMetrics, { data }))).not.toContain("0%");
  expect(renderToStaticMarkup(createElement(PredictionHistory, { items: [] }))).toContain("No pre-run snapshots");
  const offline = renderToStaticMarkup(createElement(OfflineBenchmark));
  expect(offline).toContain("111,231 runs");
  expect(offline).toContain("29,540 runs");
  expect(offline).toContain("18.21%");
  expect(offline).toContain("missed every push failure");
});

it("counts one latest check per first attempt and matches only scoped binary outcomes", async () => {
  const other = await fixture("outside-analytics");
  const { workspaceId, repository, snapshot } = await fixture("analytics");
  const run = { repositoryId: repository.id, githubRunId: snapshot.githubRunId, headSha: snapshot.headSha,
    status: "COMPLETED", conclusion: "FAILURE", workflowName: "Build" } as const;
  await prisma.workflowRun.createMany({ data: [
    run, { ...run, repositoryId: other.repository.id, conclusion: "SUCCESS" },
    { ...run, attempt: 2, conclusion: "SUCCESS" },
    { ...run, githubRunId: "124", conclusion: "CANCELLED" },
    { ...run, githubRunId: "125", headSha: "b".repeat(40) },
  ] });
  const extra = (githubRunId: string, attempt = 1) => prisma.featureSnapshot.create({ data: {
    repositoryId: repository.id, githubRunId, attempt, workflowId: "55", headSha: snapshot.headSha,
    requestDelivery: randomUUID(), trigger: "push", schemaVersion: 1, coverage: "unavailable",
    cutoff: new Date(snapshot.cutoff.getTime() - Number(githubRunId)),
  } });
  const cancelled = await extra("124");
  await extra("125");
  await recordPrediction(workspaceId, snapshot.id, 1, timeout);
  await recordPrediction(workspaceId, snapshot.id, 2, unavailable);
  await recordPrediction(workspaceId, cancelled.id, 1, timeout);
  const data = await getModelAnalytics(workspaceId, {});
  expect(data.counts).toEqual({ total: 3, checked: 2, errors: 1, unavailable: 1, outcomes: 1, pairs: 0 });
  expect(data.coverage).toBeCloseTo(2 / 3);
  expect(data.items).toMatchObject([
    { conclusion: "FAILURE", prediction: { attempt: 2, label: "Unavailable" } },
    { conclusion: "CANCELLED", prediction: { label: "Check failed" } },
    { status: null, conclusion: null, prediction: null },
  ]);
  const html = renderToStaticMarkup(createElement(PredictionHistory, { items: data.items }));
  expect(html).toContain(`repository=${repository.id}&amp;run=123&amp;attempt=1`);
  expect(html).toContain("No matching run");
  expect(html).not.toContain(other.repository.fullName);
  await expect(getModelAnalytics(other.workspaceId, {})).rejects.toThrow();
  for (let i = 126; i <= 133; i++) await extra(String(i));
  expect(await getModelAnalytics(workspaceId, { page: "999" })).toMatchObject({
    counts: { total: 11, checked: 2 }, page: 2, totalPages: 2, items: [{ githubRunId: "133" }],
  });
});

it("preserves the first concurrent result and orders deliberate retries by attempt", async () => {
  const { workspaceId, snapshot } = await fixture("race");
  const write = () => recordPrediction(workspaceId, snapshot.id, 1, timeout);
  const writes = await Promise.all([write(), write(), write()]);
  expect(writes.filter(row => row.inserted)).toHaveLength(1);
  expect(await recordPrediction(workspaceId, snapshot.id, 1, unavailable)).toEqual({ inserted: false });
  expect(await getLatestPrediction(workspaceId, snapshot.id)).toMatchObject({
    evaluationAttempt: 1, status: "ERROR", reason: "timeout",
  });
  await recordPrediction(workspaceId, snapshot.id, 2, unavailable);
  const latest = await getLatestPrediction(workspaceId, snapshot.id);
  expect(latest).toMatchObject({
    evaluationAttempt: 2, status: "UNAVAILABLE", reason: "no_eligible_model",
    modelVersion: null, threshold: null, probability: null,
    snapshot: { schemaVersion: 1, cutoff: snapshot.cutoff },
  });
  expect(JSON.stringify(latest)).not.toContain("requestDelivery");
});

it("denies foreign workspaces and hides foreign snapshot IDs", async () => {
  const a = await fixture("foreign");
  await recordPrediction(a.workspaceId, a.snapshot.id, 1, timeout);
  const b = await fixture("local");
  await expect(getLatestPrediction(a.workspaceId, a.snapshot.id)).rejects.toThrow();
  await expect(recordPrediction(a.workspaceId, a.snapshot.id, 2, timeout)).rejects.toThrow();
  expect(await getLatestPrediction(b.workspaceId, a.snapshot.id)).toBeNull();
  expect(await recordPrediction(b.workspaceId, a.snapshot.id, 2, timeout)).toEqual({ inserted: false });
  expect(await prisma.prediction.count({ where: { snapshotId: a.snapshot.id } })).toBe(1);
});

it("respects member assessment read and create permissions", async () => {
  const { workspaceId, snapshot, user } = await fixture("member");
  await recordPrediction(workspaceId, snapshot.id, 1, unavailable);
  await prisma.membership.update({
    where: { userId_workspaceId: { userId: user.id, workspaceId } }, data: { role: "MEMBER" },
  });
  expect(await getLatestPrediction(workspaceId, snapshot.id)).toMatchObject({ status: "UNAVAILABLE" });
  expect(await recordPrediction(workspaceId, snapshot.id, 2, timeout)).toEqual({ inserted: true });
});

it("rejects invalid inputs and prevents scores, edits and direct deletes in PostgreSQL", async () => {
  const { workspaceId, snapshot, repository } = await fixture("guard");
  const snapshotId = snapshot.id;
  await expect(recordPrediction(workspaceId, snapshotId, 0, timeout)).rejects.toThrow();
  const invalid = { ...timeout, message: "raw exception" };
  await expect(recordPrediction(workspaceId, snapshotId, 1, invalid)).rejects.toThrow("Invalid prediction");
  const base = { snapshotId, evaluationAttempt: 1, status: "ERROR", reason: "timeout" };
  for (const change of [{ probability: 0 }, { threshold: .5 }, { modelVersion: "offline" },
    { status: "UNAVAILABLE" }, { reason: "raw error" }, { evaluationAttempt: 0 }]) {
    await expect(prisma.prediction.create({ data: { ...base, ...change } })).rejects.toThrow();
  }
  await recordPrediction(workspaceId, snapshotId, 1, timeout);
  await expect(prisma.prediction.updateMany({ where: { snapshotId }, data: { reason: "unreachable" } }))
    .rejects.toThrow();
  await expect(prisma.prediction.deleteMany({ where: { snapshotId } })).rejects.toThrow();
  await prisma.repository.delete({ where: { id: repository.id } });
  expect(await prisma.prediction.count({ where: { snapshotId } })).toBe(0);
});
