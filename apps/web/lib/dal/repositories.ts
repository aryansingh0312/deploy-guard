
import "server-only";

import { prisma } from "@/lib/prisma";

export async function getRepositories(
  workspaceId: string
) {
  return prisma.repository.findMany({
    where: {
      workspaceId,
    },
    orderBy: {
      createdAt: "desc",
    },
    select: {
      id: true,
      name: true,
      fullName: true,
      description: true,
      defaultBranch: true,
      isPrivate: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          pullRequests: true,
          workflowRuns: true,
        },
      },
    },
  });
}

export async function getRepositoryById(
  workspaceId: string,
  repositoryId: string
) {
  return prisma.repository.findFirst({
    where: {
      id: repositoryId,
      workspaceId,
    },
    include: {
      _count: {
        select: {
          pullRequests: true,
          workflowRuns: true,
        },
      },
    },
  });
}

export async function getRepositoryCount(
  workspaceId: string
) {
  return prisma.repository.count({
    where: {
      workspaceId,
    },
  });
}
