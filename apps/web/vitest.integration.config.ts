
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

config({
    path: fileURLToPath(
        new URL(".env.test", import.meta.url)
    ),
    override: true,
});

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
    throw new Error("Test DATABASE_URL is missing");
}

const url = new URL(databaseUrl);

if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "5434" ||
    url.pathname !== "/deployguard_test"
) {
    throw new Error(
        "Integration tests must use the isolated test database"
    );
}

export default defineConfig({
    resolve: {
        alias: {
            "@": fileURLToPath(
                new URL(".", import.meta.url)
            ),
        },
    },

    test: {
        environment: "node",

        include: [
            "tests/integration/**/*.test.ts",
        ],

        setupFiles: [
            "./tests/integration/setup.ts",
        ],

        fileParallelism: false,

        testTimeout: 15000,
        hookTimeout: 30000,

        clearMocks: true,
    },
});
