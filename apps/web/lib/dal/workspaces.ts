
import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/dal/auth";
import {
    findPersonalWorkspace,
} from "@/lib/services/workspace.service";
import {
    hasPermission,
    type Permission,
} from "@/lib/permissions";
import { ForbiddenError } from "@/lib/errors";
import { redirect } from "next/navigation";


export const getCurrentWorkspace = cache(
    async () => {
        const user = await requireUser();

        const workspace =
            await findPersonalWorkspace(user.id);

        if (!workspace) {
            redirect("/onboarding");
        }

        return workspace;
    }
);


export const getPersonalWorkspace = cache(
    async () => {
        const user = await requireUser();

        return findPersonalWorkspace(user.id);
    }
);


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

        const membership =
            await prisma.membership.findUnique({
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
            throw new ForbiddenError(
                "Forbidden: workspace access denied"
            );
        }

        return membership;
    }
);



export async function requireWorkspacePermission(
    workspaceId: string,
    permission: Permission
) {
    const membership =
        await requireWorkspaceAccess(workspaceId);

    if (
        !hasPermission(
            membership.role,
            permission
        )
    ) {
        throw new ForbiddenError(
            "Forbidden: insufficient permissions"
        );
    }

    return membership;
}
