
import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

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
            "tests/unit/**/*.test.ts",
        ],

        clearMocks: true,

        coverage: {
            provider: "v8",

            reporter: [
                "text",
                "html",
                "json-summary",
            ],

            include: [
                "lib/formatters.ts",
                "lib/permissions.ts",
                "lib/search-params.ts",
                "lib/errors.ts",
                "lib/validations/workspace.ts",
                "lib/validations/account.ts",
            ],

            reportsDirectory: "./coverage",
        },
    },
});
