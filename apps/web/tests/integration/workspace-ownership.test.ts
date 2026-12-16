
import { describe, it, expect } from "vitest";

import { prisma } from "@/lib/prisma";

describe("Personal workspace ownership", () => {
    it("allows a user to own a personal workspace", async () => {
        const user = await prisma.user.create({
            data: {
                name: "Developer A",
                email: "owner@example.com",
            },
        });

        const workspace = await prisma.workspace.create({
            data: {
                name: "Personal Workspace",
                slug: `personal-${user.id}`,
                personalOwnerId: user.id,
            },
        });

        expect(workspace.personalOwnerId).toBe(user.id);
    });

    it("prevents duplicate personal workspace ownership", async () => {
        const user = await prisma.user.create({
            data: {
                email: "owner@example.com",
            },
        });

        await prisma.workspace.create({
            data: {
                name: "First Workspace",
                slug: "first-workspace",
                personalOwnerId: user.id,
            },
        });

        await expect(
            prisma.workspace.create({
                data: {
                    name: "Second Workspace",
                    slug: "second-workspace",
                    personalOwnerId: user.id,
                },
            })
        ).rejects.toMatchObject({
            code: "P2002",
        });
    });

    it("allows multiple workspaces without personal owners", async () => {
        await prisma.workspace.createMany({
            data: [
                {
                    name: "Team Alpha",
                    slug: "team-alpha",
                },
                {
                    name: "Team Beta",
                    slug: "team-beta",
                },
            ],
        });

        const count = await prisma.workspace.count({
            where: {
                personalOwnerId: null,
            },
        });

        expect(count).toBe(2);
    });

    it("rejects ownership by a nonexistent user", async () => {
        await expect(
            prisma.workspace.create({
                data: {
                    name: "Invalid Workspace",
                    slug: "invalid-workspace",
                    personalOwnerId: "nonexistent-user",
                },
            })
        ).rejects.toMatchObject({
            code: "P2003",
        });
    });

    it("prevents deleting a personal workspace owner", async () => {
        const user = await prisma.user.create({
            data: {
                email: "owner@example.com",
            },
        });

        await prisma.workspace.create({
            data: {
                name: "Personal Workspace",
                slug: "personal-workspace",
                personalOwnerId: user.id,
            },
        });

        await expect(
            prisma.user.delete({
                where: {
                    id: user.id,
                },
            })
        ).rejects.toMatchObject({
            code: "P2003",
        });
    });

    it("supports finding a workspace by its personal owner", async () => {
        const user = await prisma.user.create({
            data: {
                email: "owner@example.com",
            },
        });

        const workspace = await prisma.workspace.create({
            data: {
                name: "Personal Workspace",
                slug: "personal-workspace",
                personalOwnerId: user.id,
            },
        });

        const result = await prisma.workspace.findUnique({
            where: {
                personalOwnerId: user.id,
            },
        });

        expect(result?.id).toBe(workspace.id);
    });
});
