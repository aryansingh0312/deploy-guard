
import { describe, it, expect } from "vitest";

import {
    getRepositories,
    getRepositoryById,
    getRepositoryCount,
} from "@/lib/dal/repositories";

import {
    createWorkspaceFixture,
    authenticateAs,
} from "../helpers/fixtures";

describe("Repository integration tests", () => {
    it("returns repositories belonging to the workspace", async () => {
        const fixture =
            await createWorkspaceFixture("a");

        authenticateAs(fixture.user);

        const repositories = await getRepositories(
            fixture.workspace.id
        );

        expect(repositories).toHaveLength(1);

        expect(repositories[0].id).toBe(
            fixture.repository.id
        );
    });

    it("isolates repositories between workspaces", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        authenticateAs(a.user);

        const repositories = await getRepositories(
            a.workspace.id
        );

        expect(repositories).toHaveLength(1);

        expect(
            repositories.some(
                (repository) =>
                    repository.id === b.repository.id
            )
        ).toBe(false);
    });

    it("rejects unauthorized workspace access", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        authenticateAs(a.user);

        await expect(
            getRepositories(b.workspace.id)
        ).rejects.toThrow("Forbidden");
    });

    it("returns null for a repository outside the workspace", async () => {
        const a = await createWorkspaceFixture("a");
        const b = await createWorkspaceFixture("b");

        authenticateAs(a.user);

        const repository = await getRepositoryById(
            a.workspace.id,
            b.repository.id
        );

        expect(repository).toBeNull();
    });

    it("returns the correct workspace repository count", async () => {
        const a = await createWorkspaceFixture("a");

        await createWorkspaceFixture("b");

        authenticateAs(a.user);

        const count = await getRepositoryCount(
            a.workspace.id
        );

        expect(count).toBe(1);
    });
});
