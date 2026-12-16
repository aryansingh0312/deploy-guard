
import { vi, beforeEach, afterAll } from "vitest";

// Allow server-only modules inside the Node test runner.
vi.mock("server-only", () => ({}));

// Replace browser session authentication with a
// controlled identity for integration testing.
vi.mock("@/lib/dal/auth", () => ({
    requireUser: vi.fn(),
}));

import { prisma } from "@/lib/prisma";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
    throw new Error("Missing test database URL");
}

const url = new URL(databaseUrl);

if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "5434" ||
    url.pathname !== "/deployguard_test"
) {
    throw new Error(
        "Refusing to run cleanup outside the test database"
    );
}

beforeEach(async () => {
    await prisma.$transaction([
        prisma.workflowRun.deleteMany(),
        prisma.pullRequest.deleteMany(),
        prisma.repository.deleteMany(),
        prisma.gitHubInstallation.deleteMany(),
        prisma.gitHubInstallationState.deleteMany(),
        prisma.membership.deleteMany(),
        prisma.workspace.deleteMany(),
        prisma.session.deleteMany(),
        prisma.account.deleteMany(),
        prisma.verificationToken.deleteMany(),
        prisma.user.deleteMany(),
    ]);
});

afterAll(async () => {
    await prisma.$disconnect();
});
