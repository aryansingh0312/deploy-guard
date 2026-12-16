
import { describe, it, expect } from "vitest";

import {
    getPullRequests,
    getPullRequestStats,
} from "@/lib/dal/pull-requests";

import {
    createWorkspaceFixture,
    createPullRequestFixture,
    authenticateAs,
} from "../helpers/fixtures";

describe("Pull request integration tests", () => {
    it("returns only pull requests in the current workspace", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        await createPullRequestFixture(
            a.repository.id, 101
        );

        await createPullRequestFixture(
            b.repository.id, 201
        );

        authenticateAs(a.user);

        const result = await getPullRequests(
            a.workspace.id
        );

        expect(result.total).toBe(1);
        expect(result.items[0].number).toBe(101);
    });

    it("filters pull requests by state", async () => {
        const a = await createWorkspaceFixture("a");

        await createPullRequestFixture(
            a.repository.id, 101, "OPEN"
        );

        await createPullRequestFixture(
            a.repository.id, 102, "MERGED"
        );

        authenticateAs(a.user);

        const result = await getPullRequests(
            a.workspace.id,
            { state: "MERGED" }
        );

        expect(result.total).toBe(1);
        expect(result.items[0].number).toBe(102);
    });

    it("supports searching by pull request number", async () => {
        const a = await createWorkspaceFixture("a");

        await createPullRequestFixture(
            a.repository.id, 101
        );

        await createPullRequestFixture(
            a.repository.id, 102
        );

        authenticateAs(a.user);

        const result = await getPullRequests(
            a.workspace.id,
            { search: "#102" }
        );

        expect(result.total).toBe(1);
        expect(result.items[0].number).toBe(102);
    });

    it("supports case-insensitive title search", async () => {
        const a = await createWorkspaceFixture("a");

        await createPullRequestFixture(
            a.repository.id, 101
        );

        authenticateAs(a.user);

        const result = await getPullRequests(
            a.workspace.id,
            { search: "PULL REQUEST" }
        );

        expect(result.total).toBe(1);
    });

    it("calculates pagination correctly", async () => {
        const a = await createWorkspaceFixture("a");

        for (let number = 1; number <= 12; number++) {
            await createPullRequestFixture(
                a.repository.id,
                number
            );
        }

        authenticateAs(a.user);

        const result = await getPullRequests(
            a.workspace.id,
            {
                page: 2,
                pageSize: 5,
            }
        );

        expect(result.total).toBe(12);
        expect(result.totalPages).toBe(3);
        expect(result.page).toBe(2);
        expect(result.items).toHaveLength(5);

        expect(
            result.items.map((item) => item.number)
        ).toEqual([7, 6, 5, 4, 3]);
    });

    it("clamps out-of-range page numbers", async () => {
        const a = await createWorkspaceFixture("a");

        await createPullRequestFixture(
            a.repository.id, 101
        );

        authenticateAs(a.user);

        const result = await getPullRequests(
            a.workspace.id,
            { page: 999 }
        );

        expect(result.page).toBe(1);
        expect(result.items).toHaveLength(1);
    });

    it("prevents cross-workspace repository filtering", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        await createPullRequestFixture(
            b.repository.id, 201
        );

        authenticateAs(a.user);

        const result = await getPullRequests(
            a.workspace.id,
            {
                repositoryId: b.repository.id,
            }
        );

        expect(result.total).toBe(0);
        expect(result.items).toEqual([]);
    });

    it("rejects unauthorized workspace access", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        authenticateAs(a.user);

        await expect(
            getPullRequests(b.workspace.id)
        ).rejects.toThrow("Forbidden");
    });

    it("calculates workspace pull request statistics", async () => {
        const a = await createWorkspaceFixture("a");

        await createPullRequestFixture(
            a.repository.id, 101, "OPEN"
        );

        await createPullRequestFixture(
            a.repository.id, 102, "MERGED"
        );

        await createPullRequestFixture(
            a.repository.id, 103, "CLOSED"
        );

        authenticateAs(a.user);

        const stats = await getPullRequestStats(
            a.workspace.id
        );

        expect(stats).toEqual({
            total: 3,
            open: 1,
            merged: 1,
            closed: 1,
        });
    });
});
