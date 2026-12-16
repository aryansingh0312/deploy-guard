
import "server-only";

import { cache } from "react";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/dal/auth";
import { NotFoundError } from "@/lib/errors";

import type { AccountProfile } from "@/types/account";

export const getAccountProfile = cache(
    async (): Promise<AccountProfile> => {
        const user = await requireUser();

        const profile = await prisma.user.findUnique({
            where: {
                id: user.id,
            },

            select: {
                id: true,
                name: true,
                email: true,
                image: true,
                createdAt: true,

                accounts: {
                    select: {
                        provider: true,
                        type: true,
                    },
                },
            },
        });

        if (!profile) {
            throw new NotFoundError("Account not found");
        }

        return profile;
    }
);
