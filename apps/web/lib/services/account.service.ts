
import "server-only";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/dal/auth";

import {
    updateAccountSchema,
    type UpdateAccountInput,
} from "@/lib/validations/account";

export async function updateAccountProfile(
    input: UpdateAccountInput
) {
    const user = await requireUser();

    const data = updateAccountSchema.parse(input);

    return prisma.user.update({
        where: {
            id: user.id,
        },

        data: {
            name: data.name,
        },

        select: {
            id: true,
            name: true,
            email: true,
            image: true,
        },
    });
}
