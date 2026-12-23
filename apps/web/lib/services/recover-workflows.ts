import "server-only";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { readAppDeliveries } from "@/lib/github/client";
import { maxWebhookBytes, parseWebhook, validWebhookSignature } from "@/lib/github/webhook";

const candidate = z.object({
  id: z.string().regex(/^[1-9]\d{0,19}$/),
  guid: z.uuid(),
  event: z.literal("workflow_run"),
  action: z.literal("completed"),
  status_code: z.union([z.literal(0), z.int().min(500).max(599)]),
  delivered_at: z.iso.datetime(),
  repository_id: z.int().positive().transform(String),
  installation_id: z.int().positive().transform(String),
});
const detail = z.object({
  guid: z.uuid(),
  request: z.object({
    headers: z.record(z.string(), z.string()),
    payload: z.record(z.string(), z.unknown()),
  }),
});

async function forward(item: z.infer<typeof candidate>, secret: string) {
  const result = detail.safeParse(await readAppDeliveries(item.id));
  if (!result.success || result.data.guid !== item.guid) return false;
  const { headers, payload } = result.data.request;
  const original = new Headers(headers);
  const signature = original.get("x-hub-signature-256");
  if (!signature || original.get("x-github-delivery") !== item.guid ||
      original.get("x-github-event") !== item.event) return false;

  // GitHub returns a parsed object. Re-encoding may change the bytes. Never
  // generate a replacement signature when the original fails verification.
  const body = JSON.stringify(payload);
  const bytes = Buffer.from(body);
  if (bytes.length > maxWebhookBytes || !validWebhookSignature(bytes, signature, secret)) return false;
  const event = parseWebhook(original, bytes);
  if (event?.event !== "workflow_run" || event.action !== "completed" ||
      event.repositoryId !== item.repository_id || event.installationId !== item.installation_id) return false;

  const response = await fetch("http://127.0.0.1:3000/api/webhooks/github", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000), body,
    headers: { "content-type": "application/json", "x-github-event": item.event,
      "x-github-delivery": item.guid, "x-hub-signature-256": signature },
  });
  return response.status === 204;
}

export async function recoverWorkflows(secret: string) {
  if (!secret.trim()) throw new Error("Missing webhook configuration");
  const rows = z.array(z.unknown()).max(30).parse(await readAppDeliveries());
  const counts = { attempted: 0, accepted: 0 };
  const now = Date.now();
  for (const row of rows) {
    const item = candidate.safeParse(row).data;
    if (!item) continue;
    const age = now - Date.parse(item.delivered_at);
    if (age < 0 || age > 15 * 60_000) continue;
    const known = await prisma.webhookDelivery.findUnique({
      where: { deliveryId: item.guid }, select: { deliveryId: true },
    });
    if (known) continue;
    const connected = await prisma.repository.findFirst({
      where: { githubId: item.repository_id,
        githubInstallation: { installationId: item.installation_id, status: "ACTIVE" } },
      select: { id: true },
    });
    if (!connected) continue;
    counts.attempted++;
    try {
      if (await forward(item, secret)) counts.accepted++;
    } catch {
      // One malformed delivery or transient failure must not hide later ones.
    }
    if (counts.attempted === 5) break;
  }
  return counts;
}
