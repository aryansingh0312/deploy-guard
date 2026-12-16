
import { describe, it, expect } from "vitest";

import { prisma } from "@/lib/prisma";
import { ForbiddenError } from "@/lib/errors";

import {
    ensurePersonalWorkspace,
    findPersonalWorkspace,
} from "@/lib/services/workspace.service";

async function createUser(identifier: string) {
    return prisma.user.create({
        data: {
            name: `Developer ${identifier}`,
            email: `${identifier}@example.com`,
        },
    });
}

describe("Safe workspace provisioning", () => {
    it("creates a personal workspace and owner membership", async () => {
        const user = await createUser("a");

        const workspace =
            await ensurePersonalWorkspace(user);

        const record =
            await prisma.workspace.findUniqueOrThrow({
                where: {
                    id: workspace.id,
                },
                include: {
                    memberships: true,
                },
            });

        expect(record.personalOwnerId).toBe(user.id);
        expect(record.memberships).toHaveLength(1);
        expect(record.memberships[0].userId).toBe(user.id);
        expect(record.memberships[0].role).toBe("OWNER");
    });

    it("returns the same workspace on repeated requests", async () => {
        const user = await createUser("a");

        const first =
            await ensurePersonalWorkspace(user);

        const second =
            await ensurePersonalWorkspace(user);

        expect(first.id).toBe(second.id);

        const count = await prisma.workspace.count({
            where: {
                personalOwnerId: user.id,
            },
        });

        expect(count).toBe(1);
    });

    it("handles concurrent provisioning requests", async () => {
        const user = await createUser("a");

        const results = await Promise.all(
            Array.from(
                { length: 5 },
                () => ensurePersonalWorkspace(user)
            )
        );

        const ids = new Set(
            results.map((workspace) => workspace.id)
        );

        expect(ids.size).toBe(1);

        const count = await prisma.workspace.count({
            where: {
                personalOwnerId: user.id,
            },
        });

        expect(count).toBe(1);

        const membershipCount =
            await prisma.membership.count({
                where: {
                    workspaceId: results[0].id,
                    userId: user.id,
                },
            });

        expect(membershipCount).toBe(1);
    });

    it("does not claim a workspace with a matching legacy slug", async () => {
        const a = await createUser("a");
        const b = await createUser("b");

        const unrelatedWorkspace =
            await prisma.workspace.create({
                data: {
                    name: "Unrelated Workspace",
                    slug: `personal-${a.id}`,
                    personalOwnerId: b.id,

                    memberships: {
                        create: {
                            userId: b.id,
                            role: "OWNER",
                        },
                    },
                },
            });

        const workspace =
            await ensurePersonalWorkspace(a);

        expect(workspace.id).not.toBe(
            unrelatedWorkspace.id
        );

        const unauthorizedMembership =
            await prisma.membership.findUnique({
                where: {
                    userId_workspaceId: {
                        userId: a.id,
                        workspaceId: unrelatedWorkspace.id,
                    },
                },
            });

        expect(unauthorizedMembership).toBeNull();
    });

    it("does not restore a removed owner membership", async () => {
        const user = await createUser("a");

        const workspace =
            await ensurePersonalWorkspace(user);

        await prisma.membership.delete({
            where: {
                userId_workspaceId: {
                    userId: user.id,
                    workspaceId: workspace.id,
                },
            },
        });

        await expect(
            ensurePersonalWorkspace(user)
        ).rejects.toBeInstanceOf(ForbiddenError);

        const membership =
            await prisma.membership.findUnique({
                where: {
                    userId_workspaceId: {
                        userId: user.id,
                        workspaceId: workspace.id,
                    },
                },
            });

        expect(membership).toBeNull();
    });

    it("does not silently upgrade member permissions", async () => {
        const user = await createUser("a");

        const workspace =
            await ensurePersonalWorkspace(user);

        await prisma.membership.update({
            where: {
                userId_workspaceId: {
                    userId: user.id,
                    workspaceId: workspace.id,
                },
            },
            data: {
                role: "MEMBER",
            },
        });

        await expect(
            ensurePersonalWorkspace(user)
        ).rejects.toBeInstanceOf(ForbiddenError);

        const membership =
            await prisma.membership.findUniqueOrThrow({
                where: {
                    userId_workspaceId: {
                        userId: user.id,
                        workspaceId: workspace.id,
                    },
                },
            });

        expect(membership.role).toBe("MEMBER");
    });

    it("returns null without creating a workspace during lookup", async () => {
        const user = await createUser("a");

        const workspace =
            await findPersonalWorkspace(user.id);

        expect(workspace).toBeNull();

        const count = await prisma.workspace.count({
            where: {
                personalOwnerId: user.id,
            },
        });

        expect(count).toBe(0);
    });

    it("provides a fallback name for unnamed users", async () => {
        const user = await prisma.user.create({
            data: {
                email: "unnamed@example.com",
            },
        });

        const workspace =
            await ensurePersonalWorkspace(user);

        expect(workspace.name).toBe(
            "Personal Workspace"
        );
    });

    it("preserves existing migrated personal workspaces", async () => {
        const user = await createUser("a");

        const existing =
            await prisma.workspace.create({
                data: {
                    name: "Existing Workspace",
                    slug: `personal-${user.id}`,
                    personalOwnerId: user.id,

                    memberships: {
                        create: {
                            userId: user.id,
                            role: "OWNER",
                        },
                    },
                },
            });

        const result =
            await ensurePersonalWorkspace(user);

        expect(result.id).toBe(existing.id);
        expect(result.slug).toBe(existing.slug);
        expect(result.name).toBe(existing.name);
    });
});
