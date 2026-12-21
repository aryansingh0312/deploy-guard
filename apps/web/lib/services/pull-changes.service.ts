import "server-only";

import { z } from "zod";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { ForbiddenError, ValidationError } from "@/lib/errors";
import { getRepositoryReader } from "@/lib/github/client";
import { changeReadFailure, readPullChanges } from "@/lib/github/changes";
import { prisma } from "@/lib/prisma";

export async function collectPullChanges(workspaceId: string, input: unknown) {
  const id = z.string().min(1).max(128).safeParse(input);
  if (!id.success) throw new ValidationError("Choose a pull request.");
  const authorize = async () => {
    await requireWorkspacePermission(workspaceId, "repository:connect");
    const pull = await prisma.pullRequest.findFirst({
      where: { id: id.data, repository: { workspaceId,
        githubInstallation: { workspaceId, status: "ACTIVE", accountType: "USER" } } },
      select: { number: true, githubId: true, headSha: true, repositoryId: true,
        repository: { select: { githubId: true,
          githubInstallation: { select: { id: true, accountId: true } } } } },
    });
    const binding = pull?.repository.githubInstallation;
    if (!pull || !binding) throw new ForbiddenError("Pull request unavailable.");
    return { pull, binding };
  };

  const { pull, binding } = await authorize();
  const result = await getRepositoryReader(workspaceId, binding.id, pull.repository.githubId,
    binding.accountId, load => load())
    .then(reader => readPullChanges(reader.read, pull))
    .catch(changeReadFailure);
  const current = await authorize();
  if (current.binding.id !== binding.id || current.binding.accountId !== binding.accountId ||
      current.pull.repositoryId !== pull.repositoryId || current.pull.repository.githubId !== pull.repository.githubId ||
      current.pull.githubId !== pull.githubId || current.pull.number !== pull.number ||
      current.pull.headSha !== pull.headSha) throw new ForbiddenError("Pull request changed.");
  return result;
}
