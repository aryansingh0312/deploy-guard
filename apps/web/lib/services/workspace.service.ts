
import "server-only";

import { prisma } from "@/lib/prisma";

interface WorkspaceUser {
    id: string;
    name?: string | null;
}

export async function ensurePersonalWorkspace(
    user: WorkspaceUser
) {
    const slug = `personal-${user.id}`;

    const name = user.name?.trim()
        ? `${user.name.trim()}'s Workspace`
        : "Personal Workspace";

    return prisma.$transaction(async (tx) => {
        const workspace = await tx.workspace.upsert({
            where: {
                slug,
            },
            update: {},
            create: {
                name,
                slug,
            },
        });

        const membership = await tx.membership.upsert({
            where: {
                userId_workspaceId: {
                    userId: user.id,
                    workspaceId: workspace.id,
                },
            },
            update: {},
            create: {
                userId: user.id,
                workspaceId: workspace.id,
                role: "OWNER",
            },
        });

        return {
            id: workspace.id,
            name: workspace.name,
            slug: workspace.slug,
            role: membership.role,
        };
    });
}
