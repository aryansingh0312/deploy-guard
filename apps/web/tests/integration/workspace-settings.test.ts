
import { describe, it, expect } from "vitest";

import { prisma } from "@/lib/prisma";
import { ForbiddenError } from "@/lib/errors";

import {
    updateWorkspaceProfile,
} from "@/lib/services/workspace-settings.service";

import {
    createWorkspaceFixture,
    authenticateAs,
} from "../helpers/fixtures";

describe("Workspace settings", () => {
    it("allows owners to rename their workspace", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        await updateWorkspaceProfile(
            a.workspace.id,
            {
                name: "Engineering Workspace",
            }
        );

        const workspace =
            await prisma.workspace.findUniqueOrThrow({
                where: {
                    id: a.workspace.id,
                },
            });

        expect(workspace.name).toBe(
            "Engineering Workspace"
        );
    });

    it("allows admins to rename a workspace", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        await prisma.membership.create({
            data: {
                userId: b.user.id,
                workspaceId: a.workspace.id,
                role: "ADMIN",
            },
        });

        authenticateAs(b.user);

        await updateWorkspaceProfile(
            a.workspace.id,
            {
                name: "Updated Workspace",
            }
        );

        const workspace =
            await prisma.workspace.findUniqueOrThrow({
                where: {
                    id: a.workspace.id,
                },
            });

        expect(workspace.name).toBe(
            "Updated Workspace"
        );
    });

    it("prevents members from renaming a workspace", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        await prisma.membership.create({
            data: {
                userId: b.user.id,
                workspaceId: a.workspace.id,
                role: "MEMBER",
            },
        });

        authenticateAs(b.user);

        await expect(
            updateWorkspaceProfile(
                a.workspace.id,
                {
                    name: "Unauthorized Update",
                }
            )
        ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("prevents cross-workspace updates", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        authenticateAs(a.user);

        await expect(
            updateWorkspaceProfile(
                b.workspace.id,
                {
                    name: "Unauthorized Update",
                }
            )
        ).rejects.toBeInstanceOf(ForbiddenError);

        const workspace =
            await prisma.workspace.findUniqueOrThrow({
                where: {
                    id: b.workspace.id,
                },
            });

        expect(workspace.name).toBe(
            b.workspace.name
        );
    });

    it("rejects invalid workspace names", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        await expect(
            updateWorkspaceProfile(
                a.workspace.id,
                {
                    name: "AB",
                }
            )
        ).rejects.toThrow();

        const workspace =
            await prisma.workspace.findUniqueOrThrow({
                where: {
                    id: a.workspace.id,
                },
            });

        expect(workspace.name).toBe(
            a.workspace.name
        );
    });

    it("preserves the workspace slug during updates", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        await updateWorkspaceProfile(
            a.workspace.id,
            {
                name: "Renamed Workspace",
            }
        );

        const workspace =
            await prisma.workspace.findUniqueOrThrow({
                where: {
                    id: a.workspace.id,
                },
            });

        expect(workspace.slug).toBe(
            a.workspace.slug
        );
    });
});
