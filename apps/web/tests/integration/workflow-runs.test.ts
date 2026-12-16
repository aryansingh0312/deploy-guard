
import { describe, it, expect } from "vitest";

import { prisma } from "@/lib/prisma";

import {
    getWorkflowRuns,
    getWorkflowRunStats,
} from "@/lib/dal/workflow-runs";

import {
    createWorkspaceFixture,
    createWorkflowFixture,
    authenticateAs,
} from "../helpers/fixtures";

describe("Workflow integration tests", () => {
    it("returns workflows from the authorized workspace", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        await createWorkflowFixture(
            a.repository.id, "a", "SUCCESS", 120000
        );

        await createWorkflowFixture(
            b.repository.id, "b", "FAILURE", 60000
        );

        authenticateAs(a.user);

        const result = await getWorkflowRuns(
            a.workspace.id
        );

        expect(result.total).toBe(1);

        expect(result.items[0].repository.id).toBe(
            a.repository.id
        );
    });

    it("filters workflow runs by conclusion", async () => {
        const a = await createWorkspaceFixture("a");

        await createWorkflowFixture(
            a.repository.id, "one", "SUCCESS", 120000
        );

        await createWorkflowFixture(
            a.repository.id, "two", "FAILURE", 60000
        );

        authenticateAs(a.user);

        const result = await getWorkflowRuns(
            a.workspace.id,
            { conclusion: "FAILURE" }
        );

        expect(result.total).toBe(1);
        expect(result.items[0].conclusion).toBe("FAILURE");
    });

    it("calculates success rate and average duration", async () => {
        const a = await createWorkspaceFixture("a");

        await createWorkflowFixture(
            a.repository.id, "one", "SUCCESS", 120000
        );

        await createWorkflowFixture(
            a.repository.id, "two", "SUCCESS", 180000
        );

        await createWorkflowFixture(
            a.repository.id, "three", "FAILURE", 60000
        );

        authenticateAs(a.user);

        const stats = await getWorkflowRunStats(
            a.workspace.id
        );

        expect(stats.total).toBe(3);
        expect(stats.successful).toBe(2);
        expect(stats.failed).toBe(1);
        expect(stats.completed).toBe(3);
        expect(stats.successRate).toBe(66.7);
        expect(stats.averageDurationMs).toBe(120000);
    });

    it("returns null metrics when no workflows exist", async () => {
        const a = await createWorkspaceFixture("a");

        authenticateAs(a.user);

        const stats = await getWorkflowRunStats(
            a.workspace.id
        );

        expect(stats.total).toBe(0);
        expect(stats.successRate).toBeNull();
        expect(stats.averageDurationMs).toBeNull();
    });

    it("excludes running workflows from completed metrics", async () => {
        const a = await createWorkspaceFixture("a");

        await createWorkflowFixture(
            a.repository.id, "one", "SUCCESS", 120000
        );

        await prisma.workflowRun.create({
            data: {
                repositoryId: a.repository.id,
                githubRunId: "test-running",
                workflowName: "Running workflow",
                attempt: 1,
                status: "IN_PROGRESS",
                headSha: "running-sha",
                branch: "main",
                startedAt: new Date(),
            },
        });

        authenticateAs(a.user);

        const stats = await getWorkflowRunStats(
            a.workspace.id
        );

        expect(stats.total).toBe(2);
        expect(stats.inProgress).toBe(1);
        expect(stats.completed).toBe(1);
        expect(stats.successRate).toBe(100);
        expect(stats.averageDurationMs).toBe(120000);
    });

    it("isolates workflow statistics between workspaces", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        await createWorkflowFixture(
            a.repository.id, "a", "SUCCESS", 120000
        );

        await createWorkflowFixture(
            b.repository.id, "b", "FAILURE", 900000
        );

        authenticateAs(a.user);

        const stats = await getWorkflowRunStats(
            a.workspace.id
        );

        expect(stats.total).toBe(1);
        expect(stats.failed).toBe(0);
        expect(stats.successRate).toBe(100);
        expect(stats.averageDurationMs).toBe(120000);
    });

    it("rejects unauthorized workflow access", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        authenticateAs(a.user);

        await expect(
            getWorkflowRuns(b.workspace.id)
        ).rejects.toThrow("Forbidden");

        await expect(
            getWorkflowRunStats(b.workspace.id)
        ).rejects.toThrow("Forbidden");
    });
});
