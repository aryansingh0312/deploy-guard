import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

export async function cleanWebhookReceipts(workspaceId: string, apply = false) {
  if (!workspaceId.trim()) throw new Error("Select a workspace.");
  const where: Prisma.WebhookDeliveryWhereInput = {
    installation: { workspaceId },
    OR: [{ repositoryId: null }, { repository: { workspaceId } }],
    status: { in: ["PROCESSED", "FAILED", "STALE", "CANCELLED"] },
    updatedAt: { lt: new Date(Date.now() - 30 * 86400_000) },
  };
  const rows = await prisma.webhookDelivery.findMany({
    where, orderBy: [{ updatedAt: "asc" }, { deliveryId: "asc" }], take: 100, select: { deliveryId: true },
  });
  if (!apply || !rows.length) return rows.length;
  // A manual retry between selection and deletion must survive cleanup.
  const result = await prisma.webhookDelivery.deleteMany({
    where: { ...where, deliveryId: { in: rows.map(row => row.deliveryId) } },
  });
  return result.count;
}
