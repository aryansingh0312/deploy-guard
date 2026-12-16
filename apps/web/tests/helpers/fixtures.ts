
import { vi } from "vitest";

import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/dal/auth";

export async function createWorkspaceFixture(
    identifier: string
) {
    const user = await prisma.user.create({
        data: {
            name: `Developer ${identifier}`,
            email: `${identifier}@example.com`,
        },
    });

    const workspace = await prisma.workspace.create({
        data: {
            name: `Workspace ${identifier}`,
            slug: `test-workspace-${identifier}`,
        },
    });

    await prisma.membership.create({
        data: {
            userId: user.id,
            workspaceId: workspace.id,
            role: "OWNER",
        },
    });

    const repository = await prisma.repository.create({
        data: {
            workspaceId: workspace.id,
            githubId: `test-repo-${identifier}`,
            name: `repository-${identifier}`,
            fullName: `test/repository-${identifier}`,
            description: "Integration test repository",
            defaultBranch: "main",
            isPrivate: true,
        },
    });

    return {
        user,
        workspace,
        repository,
    };
}

export function authenticateAs(user: {
    id: string;
    name: string | null;
    email: string | null;
    image: string | null;
}) {
    vi.mocked(requireUser).mockResolvedValue({
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
    });
}

export async function createPullRequestFixture(
    repositoryId: string,
    number: number,
    state: "OPEN" | "MERGED" | "CLOSED" = "OPEN"
) {
    return prisma.pullRequest.create({
        data: {
            repositoryId,
            githubId: `test-pr-${number}`,
            number,
            title: `Pull request ${number}`,
            state,
            authorLogin: "test-developer",
            headBranch: `feature/pr-${number}`,
            baseBranch: "main",
            headSha: `test-sha-${number}`,
            additions: 100,
            deletions: 20,
            changedFiles: 5,
            openedAt: new Date(
                Date.UTC(2026, 0, 1, 0, number)
            ),
        },
    });
}

export async function createWorkflowFixture(
    repositoryId: string,
    identifier: string,
    conclusion: "SUCCESS" | "FAILURE",
    durationMs: number
) {
    const startedAt = new Date(
        "2026-01-01T10:00:00Z"
    );

    const completedAt = new Date(
        startedAt.getTime() + durationMs
    );

    return prisma.workflowRun.create({
        data: {
            repositoryId,
            githubRunId: `test-run-${identifier}`,
            attempt: 1,
            workflowName: `Build ${identifier}`,
            status: "COMPLETED",
            conclusion,
            headSha: `test-sha-${identifier}`,
            branch: "main",
            startedAt,
            completedAt,
        },
    });
}
