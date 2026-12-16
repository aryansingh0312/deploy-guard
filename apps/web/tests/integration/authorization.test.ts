
import {
    describe,
    it,
    expect,
} from "vitest";

import { prisma } from "@/lib/prisma";

import {
    requireWorkspaceAccess,
    requireWorkspacePermission,
} from "@/lib/dal/workspaces";

import { ForbiddenError } from "@/lib/errors";

import {
    createWorkspaceFixture,
    authenticateAs,
} from "../helpers/fixtures";

describe("Workspace authorization", () => {
    it("allows an owner to access their workspace", async () => {
        const a =
            await createWorkspaceFixture("a");

        authenticateAs(a.user);

        const membership =
            await requireWorkspaceAccess(
                a.workspace.id
            );

        expect(membership.userId).toBe(a.user.id);
        expect(membership.role).toBe("OWNER");
    });

    it("denies users without workspace membership", async () => {
        const a =
            await createWorkspaceFixture("a");

        const b =
            await createWorkspaceFixture("b");

        authenticateAs(a.user);

        await expect(
            requireWorkspaceAccess(b.workspace.id)
        ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("allows owners to remove repositories", async () => {
        const a =
            await createWorkspaceFixture("a");

        authenticateAs(a.user);

        const membership =
            await requireWorkspacePermission(
                a.workspace.id,
                "repository:remove"
            );

        expect(membership.role).toBe("OWNER");
    });

    it("allows admins to connect repositories", async () => {
        const a =
            await createWorkspaceFixture("a");

        const b =
            await createWorkspaceFixture("b");

        await prisma.membership.create({
            data: {
                userId: b.user.id,
                workspaceId: a.workspace.id,
                role: "ADMIN",
            },
        });

        authenticateAs(b.user);

        const membership =
            await requireWorkspacePermission(
                a.workspace.id,
                "repository:connect"
            );

        expect(membership.role).toBe("ADMIN");
    });

    it("prevents admins from deleting workspaces", async () => {
        const a =
            await createWorkspaceFixture("a");

        const b =
            await createWorkspaceFixture("b");

        await prisma.membership.create({
            data: {
                userId: b.user.id,
                workspaceId: a.workspace.id,
                role: "ADMIN",
            },
        });

        authenticateAs(b.user);

        await expect(
            requireWorkspacePermission(
                a.workspace.id,
                "workspace:delete"
            )
        ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("allows members to read repositories", async () => {
        const a =
            await createWorkspaceFixture("a");

        const b =
            await createWorkspaceFixture("b");

        await prisma.membership.create({
            data: {
                userId: b.user.id,
                workspaceId: a.workspace.id,
                role: "MEMBER",
            },
        });

        authenticateAs(b.user);

        const membership =
            await requireWorkspacePermission(
                a.workspace.id,
                "repository:read"
            );

        expect(membership.role).toBe("MEMBER");
    });

    it("prevents members from removing repositories", async () => {
        const a =
            await createWorkspaceFixture("a");

        const b =
            await createWorkspaceFixture("b");

        await prisma.membership.create({
            data: {
                userId: b.user.id,
                workspaceId: a.workspace.id,
                role: "MEMBER",
            },
        });

        authenticateAs(b.user);

        await expect(
            requireWorkspacePermission(
                a.workspace.id,
                "repository:remove"
            )
        ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("denies access after membership removal", async () => {
        const a =
            await createWorkspaceFixture("a");

        const b =
            await createWorkspaceFixture("b");

        const membership =
            await prisma.membership.create({
                data: {
                    userId: b.user.id,
                    workspaceId: a.workspace.id,
                    role: "MEMBER",
                },
            });

        await prisma.membership.delete({
            where: {
                id: membership.id,
            },
        });

        authenticateAs(b.user);

        await expect(
            requireWorkspaceAccess(a.workspace.id)
        ).rejects.toBeInstanceOf(ForbiddenError);
    });
});
