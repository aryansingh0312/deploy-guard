import "dotenv/config";
import { prisma } from "../lib/prisma";
import { cleanWebhookReceipts } from "../lib/services/webhook-retention";

async function run() {
  const [slug, flag, ...extra] = process.argv.slice(2);
  if (!slug || slug.startsWith("-") || (flag && flag !== "--apply") || extra.length) {
    throw new Error("Invalid arguments.");
  }
  const workspace = await prisma.workspace.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  const apply = flag === "--apply";
  const count = await cleanWebhookReceipts(workspace.id, apply);
  console.log(apply ? "Deleted webhook receipts:" : "Preview only. Eligible receipts in this batch:", count);
}

run().catch(() => {
  console.error("Cleanup failed. Check the database and use webhooks:cleanup <workspace-slug> [--apply].");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
