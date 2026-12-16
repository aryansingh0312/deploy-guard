
import { describe, it, expect } from "vitest";

import { prisma } from "@/lib/prisma";

import {
    getAccountProfile,
} from "@/lib/dal/account";

import {
    updateAccountProfile,
} from "@/lib/services/account.service";

import {
    createWorkspaceFixture,
    authenticateAs,
} from "../helpers/fixtures";

describe("Account management", () => {
    it("returns the authenticated user's profile", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        const profile = await getAccountProfile();

        expect(profile.id).toBe(a.user.id);
        expect(profile.name).toBe(a.user.name);
        expect(profile.email).toBe(a.user.email);
    });

    it("isolates account profiles between users", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        authenticateAs(a.user);

        const profile = await getAccountProfile();

        expect(profile.id).toBe(a.user.id);
        expect(profile.id).not.toBe(b.user.id);
    });

    it("allows users to update their display name", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        await updateAccountProfile({
            name: "Updated Developer",
        });

        const user = await prisma.user.findUniqueOrThrow({
            where: {
                id: a.user.id,
            },
        });

        expect(user.name).toBe("Updated Developer");
    });

    it("trims names before saving", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        const result = await updateAccountProfile({
            name: "  Updated Developer  ",
        });

        expect(result.name).toBe("Updated Developer");
    });

    it("rejects invalid profile updates", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        await expect(
            updateAccountProfile({
                name: "A",
            })
        ).rejects.toThrow();

        const user = await prisma.user.findUniqueOrThrow({
            where: {
                id: a.user.id,
            },
        });

        expect(user.name).toBe(a.user.name);
    });

    it("preserves the existing email address", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        const result = await updateAccountProfile({
            name: "Updated Developer",
        });

        expect(result.email).toBe(a.user.email);
        expect(result.id).toBe(a.user.id);
    });

    it("does not update another user's profile", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        authenticateAs(a.user);

        const input = {
            name: "Updated Developer",
            id: b.user.id,
            email: "attacker@example.com",
        };

        await updateAccountProfile(input);

        const otherUser =
            await prisma.user.findUniqueOrThrow({
                where: {
                    id: b.user.id,
                },
            });

        const currentUser =
            await prisma.user.findUniqueOrThrow({
                where: {
                    id: a.user.id,
                },
            });

        expect(otherUser.name).toBe(b.user.name);
        expect(otherUser.email).toBe(b.user.email);
        expect(currentUser.name).toBe("Updated Developer");
        expect(currentUser.email).toBe(a.user.email);
    });

    it("returns connected providers without OAuth secrets", async () => {
        const a = await createWorkspaceFixture("a");

        await prisma.account.create({
            data: {
                userId: a.user.id,
                provider: "github",
                type: "oauth",
                providerAccountId: "test-github-account",
                access_token: "fake-access-token",
                refresh_token: "fake-refresh-token",
                id_token: "fake-id-token",
            },
        });

        authenticateAs(a.user);

        const profile = await getAccountProfile();

        expect(profile.accounts).toEqual([
            {
                provider: "github",
                type: "oauth",
            },
        ]);

        expect(profile.accounts[0]).not.toHaveProperty(
            "access_token"
        );

        expect(profile.accounts[0]).not.toHaveProperty(
            "refresh_token"
        );

        expect(profile.accounts[0]).not.toHaveProperty(
            "id_token"
        );
    });

    it("returns an empty array without connected accounts", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        const profile = await getAccountProfile();

        expect(profile.accounts).toEqual([]);
    });

    it("preserves workspace membership after profile updates", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        await updateAccountProfile({
            name: "Updated Developer",
        });

        const membership =
            await prisma.membership.findUniqueOrThrow({
                where: {
                    userId_workspaceId: {
                        userId: a.user.id,
                        workspaceId: a.workspace.id,
                    },
                },
            });

        expect(membership.role).toBe("OWNER");
    });
});