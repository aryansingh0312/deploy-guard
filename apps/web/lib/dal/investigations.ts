import "server-only";

import { investigationInput, runEvidence, summarizeRun } from "@/lib/ci/investigation";
import { getCurrentWorkspace, requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";
import { getRepositoryReader } from "@/lib/github/client";
import { readInvestigationJobs } from "@/lib/github/investigation-jobs";

export async function getInvestigation(input: unknown) {
  const workspace = await getCurrentWorkspace();
  await requireWorkspacePermission(workspace.id, "repository:read");
  const selection = investigationInput.safeParse(input);
  if (!selection.success) return { status: "invalid_selection" } as const;

  // Use the exact repository, run and attempt. A later rerun can have a
  // different outcome. Exclude provider text and raw fields at query time.
  const row = await prisma.workflowRun.findFirst({
    where: {
      ...selection.data,
      repository: { workspaceId: workspace.id },
      status: "COMPLETED",
      conclusion: { in: ["FAILURE", "TIMED_OUT"] },
    },
    select: { id: true, conclusion: true, startedAt: true, completedAt: true },
  });
  const evidence = runEvidence.safeParse(row);
  if (!evidence.success) return { status: "unavailable" } as const;

  const run = evidence.data;
  return {
    status: "limited",
    selection: selection.data,
    evidence: [{
      id: "run:" + run.id,
      source: "workflow_run",
      conclusion: run.conclusion,
      startedAt: run.startedAt?.toISOString() ?? null,
      completedAt: run.completedAt?.toISOString() ?? null,
    }],
    report: summarizeRun(run),
  } as const;
}

// Explicit opt-in to live provider access. Keep O1's local read independent.
export async function collectInvestigation(input: unknown) {
  const base = await getInvestigation(input);
  if (base.status !== "limited") return base;
  const { id: workspaceId } = await getCurrentWorkspace();
  const member = await requireWorkspacePermission(workspaceId, "repository:connect");
  const evidence = base.evidence[0];
  const authorize = () => prisma.workflowRun.findFirst({
    where: {
      ...base.selection, status: "COMPLETED", conclusion: evidence.conclusion,
      repository: {
        workspaceId,
        workspace: { memberships: { some: { id: member.id, userId: member.userId, role: member.role } } },
      },
    },
    select: {
      id: true, headSha: true, repository: { select: {
        githubId: true, githubInstallation: { select: {
          id: true, accountId: true, installationId: true, status: true, accountType: true,
        } },
      } },
    },
  });
  const row = await authorize();
  const binding = row?.repository.githubInstallation;
  if (!row || "run:" + row.id !== evidence.id) return { status: "unavailable" } as const;
  if (!binding || binding.status !== "ACTIVE" || binding.accountType !== "USER") {
    return { ...base, jobs: { status: "unavailable" } } as const;
  }

  const jobs = await getRepositoryReader(workspaceId, binding.id, row.repository.githubId,
    binding.accountId, load => load())
    .then(reader => readInvestigationJobs(reader.read, {
      ...base.selection, githubId: row.repository.githubId, headSha: row.headSha,
      conclusion: evidence.conclusion,
    }))
    .catch(() => ({ status: "unavailable" } as const));

  // No transaction spans GitHub I/O. Discard results if ownership changed.
  const current = await authorize();
  const active = current?.repository.githubInstallation;
  if (!current || !active || active.status !== "ACTIVE" || active.accountType !== "USER" ||
      current.id !== row.id || current.headSha !== row.headSha ||
      current.repository.githubId !== row.repository.githubId || active.id !== binding.id ||
      active.accountId !== binding.accountId || active.installationId !== binding.installationId) {
    return { status: "unavailable" } as const;
  }
  return { ...base, jobs } as const;
}
