
import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/dal/auth";
import { ensurePersonalWorkspace } from "@/lib/services/workspace.service";
import {
    hasPermission,
    type Permission,
} from "@/lib/permissions";

export const getCurrentWorkspace = cache(async () => {
    const user = await requireUser();

    const membership = await prisma.membership.findFirst({
        where: {
            userId: user.id,
            workspace: {
                slug: `personal-${user.id}`,
            },
        },
        include: {
            workspace: true,
        },
    });

    if (membership) {
        return {
            id: membership.workspace.id,
            name: membership.workspace.name,
            slug: membership.workspace.slug,
            role: membership.role,
        };
    }

    return ensurePersonalWorkspace(user);
});

export const getUserWorkspaces = cache(async () => {
    const user = await requireUser();

    const memberships = await prisma.membership.findMany({
        where: {
            userId: user.id,
        },
        include: {
            workspace: true,
        },
        orderBy: {
            createdAt: "asc",
        },
    });

    return memberships.map((membership) => ({
        id: membership.workspace.id,
        name: membership.workspace.name,
        slug: membership.workspace.slug,
        role: membership.role,
    }));
});

export const requireWorkspaceAccess = cache(
    async (workspaceId: string) => {
        const user = await requireUser();

        const membership = await prisma.membership.findUnique({
            where: {
                userId_workspaceId: {
                    userId: user.id,
                    workspaceId,
                },
            },
            include: {
                workspace: true,
            },
        });

        if (!membership) {
            throw new Error("Forbidden: workspace access denied");
        }

        return membership;
    }
);

export async function requireWorkspacePermission(
    workspaceId: string,
    permission: Permission
) {
    const membership = await requireWorkspaceAccess(workspaceId);

    if (!hasPermission(membership.role, permission)) {
        throw new Error("Forbidden: insufficient permissions");
    }

    return membership;
}