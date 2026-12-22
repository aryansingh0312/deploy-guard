import "server-only";

import { investigationInput, runEvidence, summarizeRun } from "@/lib/ci/investigation";
import { getCurrentWorkspace, requireWorkspacePermission } from "@/lib/dal/workspaces";
import { prisma } from "@/lib/prisma";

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
