import "dotenv/config";
import { setTimeout as delay } from "node:timers/promises";
import { prisma } from "../lib/prisma";
import { validateEnvironment } from "../lib/environment";
import { processNextWebhook } from "../lib/services/webhook-worker";

validateEnvironment("worker");

let stopping = false;
process.on("SIGTERM", () => { stopping = true; });
process.on("SIGINT", () => { stopping = true; });

async function run() {
  const once = process.argv.includes("--once");
  do {
    const claimed = await processNextWebhook();
    if (once) console.log(claimed ? "Handled one delivery attempt." : "No webhook deliveries due.");
    else if (!claimed) await delay(3000);
  } while (!once && !stopping);
}

run().catch(() => {
  console.error("Webhook worker stopped. Check GitHub App configuration, database access and migrations.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
