
import "server-only";

import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { ForbiddenError } from "@/lib/errors";

import type {
    WorkspaceSummary,
} from "@/types/workspace";

interface WorkspaceUser {
    id: string;
    name?: string | null;
}

export async function findPersonalWorkspace(
    userId: string
): Promise<WorkspaceSummary | null> {
    const workspace =
        await prisma.workspace.findUnique({
            where: {
                personalOwnerId: userId,
            },
            include: {
                memberships: {
                    where: {
                        userId,
                    },
                    select: {
                        role: true,
                    },
                },
            },
        });

    if (!workspace) {
        return null;
    }

    const membership = workspace.memberships[0];

    if (!membership || membership.role !== "OWNER") {
        throw new ForbiddenError(
            "Personal workspace ownership is inconsistent"
        );
    }

    return {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        role: membership.role,
    };
}

export async function ensurePersonalWorkspace(
    user: WorkspaceUser
): Promise<WorkspaceSummary> {
    const existingWorkspace =
        await findPersonalWorkspace(user.id);

    if (existingWorkspace) {
        return existingWorkspace;
    }

    const displayName = user.name?.trim();

    const workspaceName = displayName
        ? `${displayName}'s Workspace`
        : "Personal Workspace";

    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const workspace =
                await prisma.workspace.create({
                    data: {
                        name: workspaceName,
                        slug: `personal-${randomUUID()}`,
                        personalOwnerId: user.id,

                        memberships: {
                            create: {
                                userId: user.id,
                                role: "OWNER",
                            },
                        },
                    },
                });

            return {
                id: workspace.id,
                name: workspace.name,
                slug: workspace.slug,
                role: "OWNER",
            };
        } catch (error) {
            if (
                error instanceof
                    Prisma.PrismaClientKnownRequestError &&
                error.code === "P2002"
            ) {
                const existing =
                    await findPersonalWorkspace(user.id);

                if (existing) {
                    return existing;
                }

                if (attempt < 2) {
                    continue;
                }
            }

            throw error;
        }
    }

    throw new Error(
        "Unable to provision personal workspace"
    );
}
