import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";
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
const positiveInt = z.int().positive().max(2147483647);
const version = z.iso.datetime({ offset: true }).nullish().transform(value => value ? new Date(value) : null);
const repositoryEvent = z.object({
  installation: z.object({ id }),
  repository: z.object({ id, owner: z.object({ id }) }),
});
const pull = repositoryEvent.extend({
  action: z.enum(["opened", "reopened", "synchronize", "closed", "edited", "ready_for_review", "converted_to_draft"]),
  number: positiveInt,
  pull_request: z.object({
    id, number: positiveInt, updated_at: version, base: z.object({ repo: z.object({ id }) }),
  }),
}).refine(event => event.number === event.pull_request.number &&
  event.repository.id === event.pull_request.base.repo.id);

// Missing prediction facts should never prevent ordinary history ingestion.
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const count = z.int().min(0).max(2147483647);
const totals = z.object({ pull_request: z.object({
  base: z.object({ sha }), head: z.object({ sha }),
  changed_files: count, additions: count, deletions: count,
}) });
const queued = z.object({ workflow_run: z.object({
  workflow_id: id, head_sha: sha, event: z.enum(["push", "pull_request"]),
  status: z.literal("queued"), conclusion: z.null(),
  pull_requests: z.tuple([z.object({
    id, number: positiveInt, base: z.object({ sha, repo: z.object({ id }) }), head: z.object({ sha }),
  })]).nullable().catch(null),
}) });

function observation(body: unknown, repositoryId: string) {
  const run = queued.safeParse(body).data?.workflow_run;
  if (!run) return null;
  const pr = run.event === "pull_request" ? run.pull_requests?.[0] : null;
  return {
    workflowId: run.workflow_id, headSha: run.head_sha, trigger: run.event,
    pull: pr && pr.base.repo.id === repositoryId ? {
      githubId: pr.id, number: pr.number, baseSha: pr.base.sha, headSha: pr.head.sha,
    } : null,
  };
}

const workflow = repositoryEvent.extend({
  action: z.enum(["requested", "in_progress", "completed"]),
  workflow_run: z.object({
    id, run_attempt: positiveInt, updated_at: version, repository: z.object({ id }),
  }),
}).refine(event => event.repository.id === event.workflow_run.repository.id);

const ping = z.object({ zen: z.string().min(1), hook_id: id.optional(), action: z.never().optional() });
const deliveryId = z.uuid();
const lifecycle = z.object({
  installation: z.object({
    id, app_id: id, target_type: z.literal("User"),
    account: z.object({ id, type: z.literal("User") }),
  }),
});
const installationEvent = lifecycle.extend({
  action: z.enum(["created", "deleted", "suspend", "unsuspend", "new_permissions_accepted"]),
});
const grantsEvent = lifecycle.extend({
  action: z.enum(["added", "removed"]),
  repositories_added: z.array(z.object({ id })),
  repositories_removed: z.array(z.object({ id })),
});

export function parseWebhook(headers: Headers, bytes: Buffer) {
  const delivery = deliveryId.safeParse(headers.get("x-github-delivery"));
  if (!delivery.success) return null;
  const event = headers.get("x-github-event");
  const body: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (event === "ping") {
    return ping.safeParse(body).success ? { event, deliveryId: delivery.data } as const : null;
  }
  if (event === "installation" || event === "installation_repositories") {
    const result = (event === "installation" ? installationEvent : grantsEvent).safeParse(body);
    if (!result.success || result.data.installation.app_id !== process.env.GITHUB_APP_ID) return null;
    const { action, installation } = result.data;
    return {
      event, action, deliveryId: delivery.data, installationId: installation.id,
      ownerId: installation.account.id, bodyDigest: createHash("sha256").update(bytes).digest("hex"),
    } as const;
  }
  if (event !== "pull_request" && event !== "workflow_run") return null;
  const result = (event === "pull_request" ? pull : workflow).safeParse(body);
  if (!result.success) return null;
  const data = result.data;
  const resource = "pull_request" in data ? data.pull_request : data.workflow_run;
  const summary = event === "pull_request" ? totals.safeParse(body).data?.pull_request : null;
  return {
    totals: summary ? { pullBaseSha: summary.base.sha, pullHeadSha: summary.head.sha,
      pullFiles: summary.changed_files, pullAdditions: summary.additions, pullDeletions: summary.deletions } : null,
    observation: data.action === "requested" && "run_attempt" in resource && resource.run_attempt === 1
      ? observation(body, data.repository.id) : null,
    event, deliveryId: delivery.data, installationId: data.installation.id,
    repositoryId: data.repository.id, ownerId: data.repository.owner.id,
    action: data.action, resourceId: resource.id, githubUpdatedAt: resource.updated_at,
    pullNumber: "number" in resource ? resource.number : null,
    runAttempt: "run_attempt" in resource ? resource.run_attempt : null,
    bodyDigest: createHash("sha256").update(bytes).digest("hex"),
  } as const;
}

export type VerifiedDelivery = Exclude<ReturnType<typeof parseWebhook>, null | { event: "ping" }>;
export type RepositoryDelivery = Extract<VerifiedDelivery, { repositoryId: string }>;
