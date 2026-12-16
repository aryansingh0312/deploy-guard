
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";

const webDirectory = fileURLToPath(
    new URL("../", import.meta.url)
);

config({
    path: fileURLToPath(
        new URL("../.env.test", import.meta.url)
    ),
    override: true,
});

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
    throw new Error("Test DATABASE_URL is missing");
}

const url = new URL(databaseUrl);

// Safety guard: never migrate the development database.
if (
    url.hostname !== "127.0.0.1" ||
    url.port !== "5434" ||
    url.pathname !== "/deployguard_test"
) {
    throw new Error(
        "Unsafe database URL. Expected the isolated test database."
    );
}

console.log("Applying test database migrations...");

const result = spawnSync(
    "pnpm",
    [
        "exec",
        "prisma",
        "migrate",
        "deploy",
        "--config",
        "prisma.config.ts",
    ],
    {
        cwd: webDirectory,
        env: {
            ...process.env,
            DATABASE_URL: databaseUrl,
        },
        stdio: "inherit",
        shell: process.platform === "win32",
    }
);

if (result.error) {
    console.error(result.error.message);
    process.exit(1);
}

if (result.status !== 0) {
    console.error("Test database migration failed.");
    process.exit(result.status ?? 1);
}

console.log("Test database is ready.");
