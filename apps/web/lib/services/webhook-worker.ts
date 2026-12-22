import "server-only";

import { z } from "zod";
import { classifyFiles } from "@/lib/ci/features";
import { readPullChanges, changeReadFailure } from "@/lib/github/changes";
import { prisma } from "@/lib/prisma";
import { evaluateRequestedRun } from "./prediction-worker";
import { deliveryAccess, GitHubApiError } from "@/lib/github/client";
import { readPullRequest, readWorkflowAttempt } from "@/lib/github/history";
import { saveHistory } from "@/lib/dal/save-history";
import { recordShadowOutcome, smokeRepository } from "@/lib/dal/shadow";
import type { Prisma } from "@/generated/prisma/client";

const maxAttempts = 3;
const completedFirst = z.object({
  repository: z.object({ id: z.int().positive().transform(String) }),
  workflow_id: z.int().positive().transform(String),
  run_attempt: z.literal(1), status: z.literal("completed"),
  head_sha: z.string().regex(/^[a-f0-9]{40}$/),
  event: z.enum(["pull_request", "push"]),
});

const queuedFirst = completedFirst.extend({
  status: z.literal("queued"), conclusion: z.null(), run_started_at: z.null(),
});

// Each claim increments a generation number. A crashed worker loses its right
// to commit when its lease expires, even if another worker has already started.
async function claim() {
  return prisma.$transaction(async tx => {
    const [next] = await tx.$queryRaw<{ deliveryId: string; attempts: number; manualRetries: number; status: string }[]>`
      SELECT "deliveryId", attempts, "manualRetries", status::text FROM "WebhookDelivery"
      WHERE status IN ('PENDING', 'PROCESSING') AND "availableAt" <= CURRENT_TIMESTAMP
      ORDER BY "availableAt", "receivedAt", "deliveryId"
      LIMIT 1 FOR UPDATE SKIP LOCKED
    `;
    if (!next) return null;
    // An expired final lease consumed its attempt. Never reset the generation
    // counter, even when an operator later requests one more attempt.
    if (next.status === "PROCESSING" && (next.manualRetries > 0 || next.attempts >= maxAttempts)) {
      await tx.webhookDelivery.update({
        where: { deliveryId: next.deliveryId },
        data: { status: "FAILED", failureCode: "EXPIRED", availableAt: new Date() },
      });
      return "expired" as const;
    }
    return tx.webhookDelivery.update({
      where: { deliveryId: next.deliveryId },
      data: { attempts: { increment: 1 }, status: "PROCESSING", failureCode: null,
        availableAt: new Date(Date.now() + 300_000) },
      select: { deliveryId: true, attempts: true, repositoryId: true, installationId: true,
        action: true, pullHeadSha: true, pullBaseSha: true, pullFiles: true, pullAdditions: true, pullDeletions: true,
        event: true, pullNumber: true, resourceId: true, runAttempt: true, githubUpdatedAt: true, manualRetries: true },
    });
  });
}

type Job = Exclude<Awaited<ReturnType<typeof claim>>, null | "expired">;

function lease(job: Job) {
  return { deliveryId: job.deliveryId, attempts: job.attempts, status: "PROCESSING" as const,
    availableAt: { gt: new Date() } };
}

async function finish(tx: Prisma.TransactionClient, job: Job, status: "CANCELLED" | "PROCESSED") {
  const result = await tx.webhookDelivery.updateMany({ where: lease(job), data: { status } });
  if (!result.count) throw new Error("Lease expired.");
}

function retry() {
  return new GitHubApiError("Provider state changed during processing.", undefined, undefined, true);
}

async function processDelivery(job: Job) {
  const access = await deliveryAccess(job.deliveryId, job.attempts);
  if (!access) {
    await prisma.$transaction(tx => finish(tx, job, "CANCELLED"));
    return;
  }
  const { binding } = access;
  const { workspaceId, installationId } = binding;
  if (access.kind === "repository") {
    const repositoryId = job.repositoryId;
    if (!repositoryId) throw new Error("Missing repository.");
    const pull = job.event === "pull_request" && job.pullNumber
      ? await readPullRequest(access.reader.read, job.pullNumber, job.resourceId) : null;
    const attempt = job.event === "workflow_run" && job.runAttempt
      ? await readWorkflowAttempt(access.reader.read, job.resourceId, job.runAttempt) : null;
    const run = attempt?.run;
    const snapshot = pull ?? run;
    if (!snapshot) throw new Error("Unsupported resource.");
    if (job.githubUpdatedAt && (!snapshot.githubUpdatedAt || snapshot.githubUpdatedAt < job.githubUpdatedAt)) {
      throw retry();
    }
    // Read outside the transaction. Optional file evidence must never block ordinary PR history.
    const changes = pull && job.pullBaseSha && job.pullHeadSha === pull.headSha &&
      ["opened", "reopened", "synchronize", "ready_for_review"].includes(job.action)
      ? await readPullChanges(access.reader.read, pull).catch(changeReadFailure) : null;
    const verified = attempt && completedFirst.safeParse(attempt.provider).data;
    await prisma.$transaction(async tx => {
      const active = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "GitHubInstallation" WHERE id = ${binding.id}
          AND "workspaceId" = ${workspaceId} AND status = 'ACTIVE' FOR SHARE
      `;
      if (!active.length) return finish(tx, job, "CANCELLED");
      const current = await tx.repository.updateMany({
        where: { id: repositoryId, workspaceId, githubId: access.githubId, githubInstallationId: binding.id,
          updatedAt: access.updatedAt,
          githubInstallation: { status: "ACTIVE", installationId, accountId: binding.accountId } },
        data: access.reader.metadata,
      });
      if (!current.count) throw retry();
      await saveHistory(tx, repositoryId, pull ? [pull] : [], run ? [run] : []);
      if (pull && changes && changes.status !== "unavailable" &&
          changes.baseSha === job.pullBaseSha && changes.headSha === job.pullHeadSha &&
          changes.totalFiles === job.pullFiles && changes.additions === job.pullAdditions &&
          changes.deletions === job.pullDeletions) {
        await tx.pullEvidence.createMany({ skipDuplicates: true, data: [{
          repositoryId, installationId, deliveryId: job.deliveryId, githubId: pull.githubId, number: pull.number,
          baseSha: changes.baseSha, headSha: changes.headSha, schemaVersion: 1, coverage: changes.status,
          totalFiles: changes.totalFiles, additions: changes.additions, deletions: changes.deletions,
          ...classifyFiles(changes),
        }] });
      }
      if (verified && verified.repository.id === access.githubId && run &&
          (run.conclusion === "SUCCESS" || run.conclusion === "FAILURE")) {
        await tx.workflowEvidence.createMany({ skipDuplicates: true, data: [{
          repositoryId, installationId, githubRunId: run.githubRunId, workflowId: verified.workflow_id,
          headSha: run.headSha, conclusion: run.conclusion,
        }] });
      }
      await finish(tx, job, "PROCESSED");
    });
    const queued = job.action === "requested" && attempt && queuedFirst.safeParse(attempt.provider).data;
    if (queued && queued.repository.id === access.githubId) {
      await evaluateRequestedRun({
        workspaceId, repositoryId, installationId, bindingId: binding.id,
        githubId: access.githubId, deliveryId: job.deliveryId, githubRunId: job.resourceId,
        workflowId: queued.workflow_id, headSha: queued.head_sha, trigger: queued.event,
      }).catch(() => console.warn("Prediction attempt unavailable."));
    }
    // Diagnostics cannot roll back normal sync or consume a webhook retry.
    if (attempt && run?.status === "COMPLETED" && run.attempt === 1 &&
        !access.reader.metadata.isPrivate && access.reader.metadata.fullName.toLowerCase() === smokeRepository) {
      await recordShadowOutcome({ repositoryId, workspaceId, installationId,
        githubId: access.githubId, githubRunId: run.githubRunId }, attempt.provider, access.reader.read)
        .catch(() => console.warn("Shadow outcome unavailable."));
    }
    return;
  }

  await prisma.$transaction(async tx => {
    const status = access.kind === "inactive" ? access.status : "ACTIVE";
    const result = await tx.gitHubInstallation.updateMany({
      where: { id: binding.id, workspaceId, installationId, updatedAt: binding.updatedAt, status: binding.status },
      data: { status, lastVerifiedAt: new Date() },
    });
    if (!result.count) throw retry();
    if (access.kind === "grants") {
      // Preserve local history and never auto-connect newly granted repositories.
      const removed = await tx.repository.findMany({
        where: { workspaceId, githubInstallationId: binding.id, githubId: { notIn: [...access.ids] } },
        select: { id: true },
      });
      const ids = removed.map(row => row.id);
      if (ids.length) {
        await tx.repository.updateMany({
          where: { workspaceId, githubInstallationId: binding.id, id: { in: ids } },
          data: { githubInstallationId: null },
        });
        await tx.webhookDelivery.updateMany({
          where: { installationId, repositoryId: { in: ids }, status: { in: ["PENDING", "PROCESSING"] } },
          data: { status: "CANCELLED" },
        });
      }
    } else if (status === "REVOKED") {
      await tx.webhookDelivery.updateMany({
        where: { installationId, deliveryId: { not: job.deliveryId }, status: { in: ["PENDING", "PROCESSING"] } },
        data: { status: "CANCELLED" },
      });
    }
    await finish(tx, job, job.repositoryId ? "CANCELLED" : "PROCESSED");
  });
}

export async function processNextWebhook() {
  const job = await claim();
  if (!job) return false;
  if (job === "expired") return true;
  try {
    if (job.attempts > maxAttempts + job.manualRetries) throw new Error("Retry limit reached.");
    await processDelivery(job);
  } catch (error) {
    const api = error instanceof GitHubApiError ? error : null;
    const retryable = !api || api.transient || api.retryAfterSeconds || api.status === 404;
    const pending = retryable && job.manualRetries === 0 && job.attempts < maxAttempts;
    const seconds = api?.retryAfterSeconds ?? 5 * 2 ** (job.attempts - 1);
    const failureCode = api?.retryAfterSeconds ? "RATE_LIMIT" :
      api?.status === 401 || api?.status === 403 ? "ACCESS" :
      api?.status === 404 ? "MISSING" : api?.transient ? "TEMPORARY" : "PROCESSING";
    await prisma.webhookDelivery.updateMany({
      where: lease(job),
      data: { status: pending ? "PENDING" : "FAILED", failureCode,
        availableAt: new Date(Date.now() + (pending || api?.retryAfterSeconds ? 1000 * seconds : 0)) },
    });
  }
  return true;
}
