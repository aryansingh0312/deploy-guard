import "server-only";

import { randomUUID } from "node:crypto";
import { investigationInput } from "@/lib/ci/investigation";
import { reportVersion, verifyInvestigation } from "@/lib/ci/saved-investigation";
import { getCurrentWorkspace, requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";
import { restoreAssistance, type InvestigationProvider } from "@/lib/services/investigation-provider";
import { investigateFailure } from "@/lib/services/investigation.service";

const unavailable = { status: "unavailable" } as const;
const running = { status: "running" } as const;
const leaseMs = 3 * 60_000;

async function resolveRun(input: unknown, write: boolean) {
  const { id: workspaceId } = await getCurrentWorkspace();
  const member = await requireWorkspacePermission(workspaceId, write ? "repository:connect" : "repository:read");
  const parsed = investigationInput.safeParse(input);
  if (!parsed.success) return { status: "invalid_selection" } as const;
  const selection = parsed.data;
  const scope = {
    ...selection, status: "COMPLETED" as const,
    repository: { workspaceId, workspace: { memberships: { some: {
      id: member.id, userId: member.userId, role: member.role,
    } } } },
  };
  const run = await prisma.workflowRun.findFirst({
    where: { ...scope, conclusion: { in: ["FAILURE", "TIMED_OUT"] } },
    select: { id: true, conclusion: true, headSha: true,
      repository: { select: { githubInstallationId: true, githubId: true,
        githubInstallation: { select: { status: true } } } } },
  });
  if (!run) return unavailable;
  const key = { workflowRunId: run.id, version: reportVersion };
  const where = { ...key, workflowRun: { ...scope, conclusion: run.conclusion, headSha: run.headSha,
    repository: { ...scope.repository, githubId: run.repository.githubId,
      githubInstallationId: run.repository.githubInstallationId,
      ...(run.repository.githubInstallation && {
        githubInstallation: { status: run.repository.githubInstallation.status },
      }),
    } } };
  return { status: "authorized", selection, run, key, where } as const;
}

type Scope = Extract<Awaited<ReturnType<typeof resolveRun>>, { status: "authorized" }>;

async function readSaved({ where, selection, run }: Scope) {
  const row = await prisma.investigation.findFirst({ where });
  if (!row) return { status: "missing" } as const;
  if (row.status === "RUNNING" && row.expiresAt && row.expiresAt > new Date()) return running;
  if (row.status !== "LIMITED") return { status: "failed" } as const;
  const verified = verifyInvestigation(selection, run, row.evidence, row.report);
  if (!verified) return unavailable;
  const assistance = restoreAssistance(verified.report, row);
  if (!assistance) return unavailable;
  return { status: "limited", selection, ...verified.facts, report: verified.report,
    assistance, finishedAt: row.finishedAt } as const;
}

export async function getSavedInvestigation(input: unknown) {
  const scope = await resolveRun(input, false);
  return scope.status === "authorized" ? readSaved(scope) : scope;
}

// A caller supplies only the selection. Provider injection is server-side.
// Concurrent requests share a database claim, never a transaction across I/O.
export async function getOrCreateInvestigation(input: unknown, provider?: InvestigationProvider) {
  const scope = await resolveRun(input, true);
  if (scope.status !== "authorized") return scope;
  const existing = await readSaved(scope);
  if (existing.status !== "missing" && existing.status !== "failed") return existing;

  const { key, where, selection, run } = scope;
  const claimId = randomUUID();
  const now = new Date();
  const claim = { status: "RUNNING", claimId, expiresAt: new Date(now.getTime() + leaseMs) };
  const acquired = existing.status === "missing"
    ? await prisma.investigation.createMany({ data: [{ ...key, ...claim }], skipDuplicates: true })
    : await prisma.investigation.updateMany({
      where: { ...where, OR: [{ status: "FAILED" }, { status: "RUNNING", expiresAt: { lte: now } }] },
      data: { ...claim, finishedAt: null },
    });
  if (!acquired.count) return readSaved(scope);

  const owned = { ...where, status: "RUNNING", claimId };
  let committed = false;
  try {
    const result = await investigateFailure(selection, provider);
    if (result.status !== "limited") return unavailable;
    const verified = verifyInvestigation(selection, run, {
      evidence: result.evidence, jobs: result.jobs, log: "log" in result ? result.log : undefined,
    }, result.report);
    if (!verified) return unavailable;
    const { assistance } = result;
    const finishedAt = new Date();
    const saved = await prisma.investigation.updateMany({
      where: { ...owned, expiresAt: { gt: finishedAt } },
      data: {
        status: "LIMITED", finishedAt, claimId: null, expiresAt: null,
        evidence: verified.facts, report: verified.report, providerStatus: assistance.status,
        fallbackReason: assistance.status === "fallback" ? assistance.reason : null,
        highlights: assistance.status === "validated" ? assistance.highlights.map(h => h.category) : [],
      },
    });
    if (!saved.count) return unavailable;
    committed = true;
    return readSaved(scope);
  } finally {
    // A crash is recovered by lease expiry. Never clear another caller's claim.
    if (!committed) await prisma.investigation.updateMany({
      where: owned, data: { status: "FAILED", claimId: null, expiresAt: null, finishedAt: new Date() },
    });
  }
}
