import "server-only";

import { z } from "zod";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { ConflictError, ValidationError } from "@/lib/errors";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const manualLimit = 2;
const reasons = new Map([
  ["RATE_LIMIT", "GitHub rate limit reached."],
  ["ACCESS", "Check the GitHub App permissions."],
  ["MISSING", "GitHub could not find the resource."],
  ["TEMPORARY", "GitHub was temporarily unavailable."],
  ["EXPIRED", "The worker did not finish in time."],
]);

function scope(workspaceId: string) {
  return {
    status: "FAILED" as const,
    installation: { workspaceId, accountType: "USER" as const },
    OR: [
      { repositoryId: null, event: { in: ["installation", "installation_repositories"] } },
      { repository: { workspaceId }, event: { in: ["pull_request", "workflow_run"] } },
    ],
  };
}

export async function getWebhookFailures(workspaceId: string) {
  const member = await requireWorkspacePermission(workspaceId, "repository:read");
  const canManage = hasPermission(member.role, "repository:connect");
  const rows = await prisma.webhookDelivery.findMany({
    where: scope(workspaceId),
    orderBy: [{ manualRetries: "asc" }, { updatedAt: "desc" }, { deliveryId: "asc" }],
    take: 10,
    select: {
      deliveryId: true, event: true, failureCode: true, updatedAt: true, availableAt: true, manualRetries: true,
      repository: { select: { fullName: true, githubInstallationId: true } },
      installation: { select: { id: true, status: true } },
    },
  });
  const now = new Date();
  return rows.map(row => {
    const linked = row.repository ? row.repository.githubInstallationId === row.installation.id &&
      row.installation.status === "ACTIVE" : row.installation.status !== "REVOKED";
    const remaining = manualLimit - row.manualRetries;
    const retryAt = row.availableAt > now ? row.availableAt : null;
    return {
      id: row.deliveryId, name: row.repository?.fullName ?? "GitHub installation",
      event: row.event === "pull_request" ? "Pull request" : row.event === "workflow_run" ? "Workflow run" : "Access update",
      reason: reasons.get(row.failureCode ?? "") ?? "The worker could not process this update.",
      failedAt: row.updatedAt, retryAt, remaining, linked,
      canRetry: canManage && linked && remaining > 0 && !retryAt,
    };
  });
}

export async function retryWebhook(workspaceId: string, input: unknown) {
  const member = await requireWorkspacePermission(workspaceId, "repository:connect");
  const parsed = z.uuid().safeParse(input);
  if (!parsed.success) throw new ValidationError("Invalid delivery ID.");
  const unavailable = new ConflictError("This delivery cannot be retried. Refresh the page to check its status.");
  const where = { ...scope(workspaceId), deliveryId: parsed.data, availableAt: { lte: new Date() } };
  const row = await prisma.webhookDelivery.findFirst({
    where, select: { repositoryId: true, manualRetries: true, installation: { select: { id: true } } },
  });
  if (!row || row.manualRetries >= manualLimit) throw unavailable;

  // Check membership, binding and the retry counter in the same conditional write.
  const result = await prisma.webhookDelivery.updateMany({
    where: {
      ...where, manualRetries: row.manualRetries, repositoryId: row.repositoryId,
      installation: {
        ...where.installation, id: row.installation.id,
        status: row.repositoryId ? "ACTIVE" : { in: ["ACTIVE", "SUSPENDED"] },
        workspace: { memberships: { some: { id: member.id, userId: member.userId, role: member.role } } },
      },
      ...(row.repositoryId && { repository: { workspaceId, githubInstallationId: row.installation.id } }),
    },
    data: { status: "PENDING", manualRetries: { increment: 1 }, failureCode: null, availableAt: new Date() },
  });
  if (!result.count) throw unavailable;
}
