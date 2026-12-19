import { registerWebhookDelivery } from "@/lib/dal/github-webhooks";
import { parseWebhook, readWebhookBytes, validWebhookSignature } from "@/lib/github/webhook";

function respond(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret?.trim()) return respond(503);
  const signature = request.headers.get("x-hub-signature-256");
  if (!signature) return respond(401);
  const type = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return respond(415);

  let delivery;
  try {
    const bytes = await readWebhookBytes(request);
    if (!bytes) return respond(413);
    if (!validWebhookSignature(bytes, signature, secret)) return respond(401);
    delivery = parseWebhook(request.headers, bytes);
  } catch {
    return respond(400);
  }
  if (!delivery) return respond(400);
  if (delivery.event === "ping") return respond(204);

  try {
    const result = await registerWebhookDelivery(delivery);
    if (result === "forbidden") return respond(403);
    if (result === "conflict") return respond(409);
    return respond(204);
  } catch {
    return respond(503);
  }
}
