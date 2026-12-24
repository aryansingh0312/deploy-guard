import "server-only";

import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { assessPreRun } from "@/lib/ci/rules";
import { investigationInput } from "@/lib/ci/investigation";
import { reportVersion } from "@/lib/ci/saved-investigation";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";
import type { predictionResult } from "@/lib/services/ml-client";
import { getSingleParam, parsePage, type SearchParams } from "@/lib/search-params";

const severity = z.enum(["low", "medium", "unknown"]);
type Result = z.infer<typeof predictionResult>;
const unavailable = {
  no_eligible_model: "No model is approved for live predictions.",
  unsupported_schema: "The model service does not support this feature version.",
  unsupported_attempt: "The model service does not support this workflow attempt.",
} satisfies Record<Extract<Result, { ok: true }>["data"]["reason"], string>;
const errors = {
  not_configured: "The prediction service was not configured.",
  invalid_config: "The prediction service configuration was invalid.",
  invalid_snapshot: "The saved workflow inputs could not be validated.",
  unauthorized: "The prediction service denied access.",
  timeout: "The prediction service timed out.",
  unreachable: "The prediction service could not be reached.",
  http_error: "The prediction service returned an error.",
  invalid_response: "The service response could not be verified.",
} satisfies Record<Extract<Result, { ok: false }>["reason"], string>;

export function predictionSummary(row?: {
  evaluationAttempt: number; recordedAt: Date; status: string; reason: string;
}) {
  if (!row) return null;
  const messages: Record<string, string> = row.status === "UNAVAILABLE" ? unavailable :
    row.status === "ERROR" ? errors : {};
  const message = Object.hasOwn(messages, row.reason)
    ? messages[row.reason] : "The saved prediction status could not be verified.";
  return {
    attempt: row.evaluationAttempt, recordedAt: row.recordedAt, message,
    label: row.status === "ERROR" ? "Check failed" : "Unavailable",
  };
}
const inputs = z.object({
  schemaVersion: z.literal(1),
  coverage: z.enum(["complete", "partial", "unavailable"]),
  ci: z.boolean().nullable(),
  dependencies: z.boolean().nullable(),
  churn: z.int().nonnegative().nullable(),
});

function investigationLabel(row?: { status: string; expiresAt: Date | null }) {
  if (!row) return "Not started";
  if (row.status === "LIMITED") return "Limited report saved";
  if (row.status === "FAILED") return "Failed";
  if (row.status === "RUNNING" && row.expiresAt) {
    return row.expiresAt > new Date() ? "Running" : "Expired";
  }
  return "Status unavailable";
}

export async function getAssessments(workspaceId: string, params: SearchParams = {}) {
  await requireWorkspacePermission(workspaceId, "assessment:read");
  await requireWorkspacePermission(workspaceId, "repository:read");
  const repositoryId = getSingleParam(params.repository) || undefined;
  const snapshotId = getSingleParam(params.snapshot) || undefined;
  const filter = severity.safeParse(getSingleParam(params.severity)).data;
  const coverage = inputs.shape.coverage.safeParse(getSingleParam(params.coverage)).data;
  const repositories = await prisma.repository.findMany({
    where: { workspaceId }, orderBy: { fullName: "asc" }, select: { id: true, fullName: true },
  });
  const pageSize = 5;
  const where = {
    stage: "PRE_RUN", snapshotId, severity: filter, snapshot: { repositoryId, coverage, repository: { workspaceId } },
  };
  const total = await prisma.riskAssessment.count({ where });
  const totalPages = Math.ceil(total / pageSize);
  const page = Math.min(parsePage(params.page), totalPages || 1);
  const rows = await prisma.riskAssessment.findMany({
    where, take: pageSize, skip: (page - 1) * pageSize,
    orderBy: [{ snapshot: { cutoff: "desc" } }, { snapshotId: "desc" }],
    select: {
      snapshotId: true, severity: true, ruleVersion: true, findings: true,
      snapshot: { select: {
        repository: { select: { id: true, fullName: true } }, cutoff: true, githubRunId: true,
        attempt: true, headSha: true, pullNumber: true, trigger: true, schemaVersion: true,
        coverage: true, filesChanged: true, churn: true, ci: true, dependencies: true,
        predictions: {
          orderBy: { evaluationAttempt: "desc" }, take: 1,
          select: { evaluationAttempt: true, recordedAt: true, status: true, reason: true },
        },
      } },
    },
  });

  // Outcomes arrive after the cutoff. Keep them out of rule replay and prediction inputs.
  const runs = rows.length ? await prisma.workflowRun.findMany({
    where: {
      repository: { workspaceId },
      OR: rows.map(({ snapshot: s }) => ({
        repositoryId: s.repository.id, githubRunId: s.githubRunId, attempt: s.attempt, headSha: s.headSha,
      })),
    },
    select: {
      repositoryId: true, githubRunId: true, attempt: true, headSha: true, status: true, conclusion: true,
      investigations: { where: { version: reportVersion }, select: { status: true, expiresAt: true } },
    },
  }) : [];

  const items = rows.map(({ snapshotId, snapshot, ruleVersion, severity, findings }) => {
    const { repository, cutoff, githubRunId, headSha, pullNumber, trigger, filesChanged } = snapshot;
    const run = runs.find(r => r.repositoryId === repository.id && r.githubRunId === githubRunId &&
      r.attempt === snapshot.attempt && r.headSha === headSha);
    const eligible = run?.status === "COMPLETED" &&
      (run.conclusion === "FAILURE" || run.conclusion === "TIMED_OUT") &&
      investigationInput.safeParse({ repositoryId: repository.id, githubRunId, attempt: snapshot.attempt }).success;
    const workflow = run ? {
      status: run.status, conclusion: run.conclusion,
      investigation: eligible ? investigationLabel(run.investigations[0]) : null,
    } : null;
    const parsed = inputs.safeParse({ ...snapshot, churn: snapshot.churn === null ? null : Number(snapshot.churn) });
    // Replay v1 and require an exact match before exposing any stored JSON to the UI.
    const replay = parsed.success && ruleVersion === 1
      ? { ...assessPreRun(parsed.data), evidence: parsed.data, filesChanged } : null;
    const report = replay && replay.severity === severity && isDeepStrictEqual(replay.findings, findings)
      ? replay : null;
    return { id: snapshotId, repository, cutoff, githubRunId, attempt: snapshot.attempt, headSha, pullNumber, trigger, report,
      workflow, prediction: predictionSummary(snapshot.predictions[0]) };
  });
  return { items, repositories, repositoryId, snapshotId, severity: filter, coverage, page, pageSize, total, totalPages };
}

export type AssessmentItem = Awaited<ReturnType<typeof getAssessments>>["items"][number];
