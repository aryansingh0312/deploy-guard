import "dotenv/config";
import { setTimeout as delay } from "node:timers/promises";
import { prisma } from "../lib/prisma";
import { recoverWorkflows } from "../lib/services/recover-workflows";

const once = process.argv.includes("--once");
const stop = new AbortController();
process.on("SIGTERM", () => stop.abort());
process.on("SIGINT", () => stop.abort());

async function run() {
  const db = new URL(process.env.DATABASE_URL ?? "");
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (db.host !== "127.0.0.1:5433" || db.pathname !== "/deployguard" ||
      process.env.NODE_ENV === "production" || !secret?.trim()) throw new Error();
  do {
    try {
      const { attempted, accepted } = await recoverWorkflows(secret);
      if (once || attempted) console.log("Workflow deliveries attempted %d, accepted %d.", attempted, accepted);
      if (once && attempted !== accepted) process.exitCode = 1;
    } catch {
      console.error("Workflow recovery failed. Check GitHub access and the development database.");
      if (once) process.exitCode = 1;
    }
    if (!once) await delay(60_000, undefined, { signal: stop.signal }).catch(() => {});
  } while (!once && !stop.signal.aborted);
}

run().catch(() => {
  console.error("Local recovery requires the DeployGuard development database and webhook secret.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
