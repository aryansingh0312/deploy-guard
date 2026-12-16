
import "server-only";

import { prisma } from "@/lib/prisma";
import { ForbiddenError } from "@/lib/errors";

import {
    requireWorkspacePermission,
} from "@/lib/dal/workspaces";

import {
    updateWorkspaceSchema,
    type UpdateWorkspaceInput,
} from "@/lib/validations/workspace";

export async function updateWorkspaceProfile(
    workspaceId: string,
    input: UpdateWorkspaceInput
) {
    const membership =
        await requireWorkspacePermission(
            workspaceId,
            "workspace:update"
        );

    const data = updateWorkspaceSchema.parse(input);

    const result = await prisma.workspace.updateMany({
        where: {
            id: workspaceId,

            memberships: {
                some: {
                    userId: membership.userId,
                    role: {
                        in: ["OWNER", "ADMIN"],
                    },
                },
            },
        },

        data: {
            name: data.name,
        },
    });

    if (result.count !== 1) {
        throw new ForbiddenError(
            "Forbidden: workspace update denied"
        );
    }

    return {
        id: workspaceId,
        name: data.name,
    };
}
