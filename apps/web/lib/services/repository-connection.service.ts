import "server-only";

import { z } from "zod";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { ConflictError, ForbiddenError, ValidationError } from "@/lib/errors";
import { listInstallationRepositories, repositoryPageSize } from "@/lib/github/client";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import type { RepositoryOption } from "@/types/repository";

const selection = z.object({
  bindingId: z.string().min(1).max(128),
  page: z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive()),
  ids: z.array(z.string().regex(/^[1-9]\d{0,18}$/)).min(1).max(repositoryPageSize),
});

async function grantedPage(workspaceId: string, page: number, bindingId?: string) {
  const member = await requireWorkspacePermission(workspaceId, "repository:connect");
  const binding = await prisma.gitHubInstallation.findFirst({
    where: { workspaceId, id: bindingId, status: "ACTIVE", accountType: "USER" },
    orderBy: { lastVerifiedAt: "desc" },
    select: { id: true, accountId: true },
  });
  if (!binding) return null;

  const result = await listInstallationRepositories(workspaceId, binding.id, page);
  if (result.repositories.some((repo) => repo.ownerId !== binding.accountId)) {
    throw new ForbiddenError("GitHub returned a different repository owner.");
  }
  return { ...result, binding, member };
}

export async function discoverRepositories(workspaceId: string, page: number) {
  const grants = await grantedPage(workspaceId, page);
  if (!grants) return null;

  const existing = await prisma.repository.findMany({
    where: { workspaceId, githubId: { in: grants.repositories.map((repo) => repo.githubId) } },
    select: { githubId: true, githubInstallationId: true },
  });
  const links = new Map(existing.map((row) => [row.githubId, row.githubInstallationId]));
  const options: RepositoryOption[] = grants.repositories.map((repo) => {
    const link = links.get(repo.githubId);
    return {
      githubId: repo.githubId,
      fullName: repo.fullName,
      defaultBranch: repo.defaultBranch,
      isPrivate: repo.isPrivate,
      availability: !link ? "available" : link === grants.binding.id ? "connected" : "other-installation",
    };
  });
  return { bindingId: grants.binding.id, total: grants.total, options };
}

export async function connectRepositories(workspaceId: string, form: FormData) {
  const parsed = selection.safeParse({
    bindingId: form.get("bindingId"), page: form.get("page"), ids: form.getAll("repositoryId"),
  });
  if (!parsed.success) throw new ValidationError("Select repositories from the current page.");
  const { bindingId, page, ids } = parsed.data;
  const grants = await grantedPage(workspaceId, page, bindingId);
  if (!grants) throw new ForbiddenError("This GitHub connection is unavailable.");

  // Re-fetch before every write. Never persist names or visibility supplied by the browser.
  const byId = new Map(grants.repositories.map((repo) => [repo.githubId, repo]));
  const rows = [...new Set(ids)].sort().map((githubId) => {
    const repo = byId.get(githubId);
    if (!repo) throw new ValidationError("GitHub access changed. Refresh the list and select again.");
    const { name, fullName, description, defaultBranch, isPrivate } = repo;
    return { workspaceId, githubId, githubInstallationId: bindingId,
      name, fullName, description, defaultBranch, isPrivate };
  });

  await prisma.$transaction(async (tx) => {
    const member = await tx.membership.findFirst({
      where: { id: grants.member.id, workspaceId, userId: grants.member.userId },
      select: { role: true },
    });
    const binding = await tx.gitHubInstallation.findFirst({
      where: { id: bindingId, workspaceId, status: "ACTIVE", accountId: grants.binding.accountId },
      select: { id: true },
    });
    if (!member || !hasPermission(member.role, "repository:connect") || !binding) {
      throw new ForbiddenError("Repository connection permission changed.");
    }

    // Retain legacy row IDs and history. Never transfer a link from another installation.
    await tx.repository.createMany({ data: rows, skipDuplicates: true });
    for (const { workspaceId, githubId, ...metadata } of rows) {
      const updated = await tx.repository.updateMany({
        where: { workspaceId, githubId, OR: [
          { githubInstallationId: null }, { githubInstallationId: bindingId },
        ] },
        data: metadata,
      });
      if (updated.count !== 1) throw new ConflictError("A repository is linked to a different installation.");
    }
  });
}
