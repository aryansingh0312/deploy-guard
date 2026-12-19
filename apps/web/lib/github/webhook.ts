import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

// This endpoint only accepts small JSON event envelopes.
export const maxWebhookBytes = 1024 * 1024;

export async function readWebhookBytes(request: Request): Promise<Buffer | null> {
  const length = request.headers.get("content-length");
  if (length !== null && Number(length) > maxWebhookBytes) return null;
  if (!request.body) return Buffer.alloc(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxWebhookBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, size);
  } finally {
    reader.releaseLock();
  }
}

export function validWebhookSignature(bytes: Buffer, signature: string, secret: string) {
  if (!/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const expected = createHmac("sha256", secret).update(bytes).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex"));
}

const id = z.int().positive().transform(String);
const repositoryEvent = z.object({
  installation: z.object({ id }),
  repository: z.object({ id, owner: z.object({ id }) }),
});
const pull = repositoryEvent.extend({
  action: z.enum(["opened", "reopened", "synchronize", "closed", "edited", "ready_for_review", "converted_to_draft"]),
  number: id,
  pull_request: z.object({
    id, number: id, base: z.object({ repo: z.object({ id }) }),
  }),
}).refine(event => event.number === event.pull_request.number &&
  event.repository.id === event.pull_request.base.repo.id);

const workflow = repositoryEvent.extend({
  action: z.enum(["requested", "in_progress", "completed"]),
  workflow_run: z.object({
    id, run_attempt: z.int().positive(), repository: z.object({ id }),
  }),
}).refine(event => event.repository.id === event.workflow_run.repository.id);

const ping = z.object({ zen: z.string().min(1), hook_id: id.optional(), action: z.never().optional() });
const deliveryId = z.uuid();

export function parseWebhook(headers: Headers, bytes: Buffer) {
  const delivery = deliveryId.safeParse(headers.get("x-github-delivery"));
  if (!delivery.success) return null;
  const event = headers.get("x-github-event");
  const body: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (event === "ping") {
    return ping.safeParse(body).success ? { event, deliveryId: delivery.data } as const : null;
  }
  if (event !== "pull_request" && event !== "workflow_run") return null;
  const result = (event === "pull_request" ? pull : workflow).safeParse(body);
  if (!result.success) return null;
  const { installation, repository } = result.data;
  return {
    event, deliveryId: delivery.data, installationId: installation.id,
    repositoryId: repository.id, ownerId: repository.owner.id,
  } as const;
}
