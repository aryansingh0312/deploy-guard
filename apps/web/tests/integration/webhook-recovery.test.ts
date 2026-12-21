import { randomUUID } from "node:crypto";
import { expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { retryFailedWebhook } from "@/actions/repositories";
import { prisma } from "@/lib/prisma";
import { getWebhookFailures, retryWebhook } from "@/lib/services/webhook-recovery";
import { cleanWebhookReceipts } from "@/lib/services/webhook-retention";
import { initialActionState } from "@/types/action";
import { authenticateAs, createWorkspaceFixture } from "../helpers/fixtures";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

async function fixture(key = "one") {
  const { workspace, user, repository } = await createWorkspaceFixture(key);
  const workspaceId = workspace.id;
  await prisma.workspace.update({ where: { id: workspaceId }, data: { personalOwnerId: user.id } });
  const binding = await prisma.gitHubInstallation.create({ data: {
    workspaceId, installationId: key === "one" ? "101" : "202", accountId: "42", accountLogin: "dev",
    accountType: "USER", lastVerifiedAt: new Date(), status: "ACTIVE",
  } });
  await prisma.repository.update({ where: { id: repository.id }, data: { githubInstallationId: binding.id } });
  const receipt = await prisma.webhookDelivery.create({ data: {
    deliveryId: randomUUID(), installationId: binding.installationId, repositoryId: repository.id,
    event: "workflow_run", action: "completed", resourceId: "44", runAttempt: 1, bodyDigest: "a".repeat(64),
    attempts: 3, status: "FAILED", failureCode: "ACCESS", availableAt: new Date(0),
  } });
  authenticateAs(user);
  const where = { deliveryId: receipt.deliveryId };
  return { workspaceId, user, repository, binding, receipt, where, retry: () => retryWebhook(workspaceId, where.deliveryId) };
}

it("shows only scoped failure summaries and ignores browser workspace fields", async () => {
  const other = await fixture("two");
  const { workspaceId, where, retry } = await fixture();
  const failures = await getWebhookFailures(workspaceId);
  expect(failures).toMatchObject([{ id: where.deliveryId, canRetry: true, remaining: 2 }]);
  expect(failures[0]).not.toHaveProperty("bodyDigest");
  const form = new FormData();
  form.set("workspaceId", other.workspaceId);
  form.set("deliveryId", other.where.deliveryId);
  expect((await retryFailedWebhook(initialActionState, form)).status).toBe("error");
  expect(await prisma.webhookDelivery.findUnique({ where: other.where })).toMatchObject({ status: "FAILED" });
  form.set("deliveryId", where.deliveryId);
  expect((await retryFailedWebhook(initialActionState, form)).status).toBe("success");
  expect(revalidatePath).toHaveBeenCalledWith("/dashboard/repositories");
  await expect(retry()).rejects.toMatchObject({ code: "CONFLICT" });
});

it("blocks members, rejects invalid IDs and permits an admin", async () => {
  const { workspaceId, retry } = await fixture();
  await expect(retryWebhook(workspaceId, "bad")).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  await prisma.membership.updateMany({ where: { workspaceId }, data: { role: "MEMBER" } });
  expect((await getWebhookFailures(workspaceId))[0].canRetry).toBe(false);
  await expect(retry()).rejects.toMatchObject({ code: "FORBIDDEN" });
  await prisma.membership.updateMany({ where: { workspaceId }, data: { role: "ADMIN" } });
  await retry();
});

it("admits one concurrent click and allows at most two manual retries without resetting attempts", async () => {
  const { retry, where } = await fixture();
  const results = await Promise.allSettled([retry(), retry()]);
  expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
  expect(await prisma.webhookDelivery.findUnique({ where })).toMatchObject({
    attempts: 3, manualRetries: 1, status: "PENDING", failureCode: null,
  });
  await prisma.webhookDelivery.update({ where, data: { status: "FAILED", attempts: 4 } });
  await retry();
  await prisma.webhookDelivery.update({ where, data: { status: "FAILED", attempts: 5 } });
  await expect(retry()).rejects.toMatchObject({ code: "CONFLICT" });
});

it("enforces the cooldown, rejects detached repositories and hides unsafe failure text", async () => {
  const { repository, workspaceId, where, retry } = await fixture();
  await prisma.webhookDelivery.update({ where, data: {
    availableAt: new Date(Date.now() + 60000), failureCode: "private error detail",
  } });
  const [failure] = await getWebhookFailures(workspaceId);
  expect(failure.reason).not.toContain("private");
  expect(failure.canRetry).toBe(false);
  await expect(retry()).rejects.toMatchObject({ code: "CONFLICT" });
  await prisma.webhookDelivery.update({ where, data: { availableAt: new Date(0) } });
  await prisma.repository.update({ where: { id: repository.id }, data: { githubInstallationId: null } });
  await expect(retry()).rejects.toMatchObject({ code: "CONFLICT" });
});

it("permits suspended installation recovery but blocks revoked bindings", async () => {
  const { binding, where, retry } = await fixture();
  await prisma.webhookDelivery.update({ where, data: { repositoryId: null, event: "installation" } });
  await prisma.gitHubInstallation.update({ where: { id: binding.id }, data: { status: "SUSPENDED" } });
  await retry();
  await prisma.webhookDelivery.update({ where, data: { status: "FAILED" } });
  await prisma.gitHubInstallation.update({ where: { id: binding.id }, data: { status: "REVOKED" } });
  await expect(retry()).rejects.toMatchObject({ code: "CONFLICT" });
});

it("previews and deletes only aged terminal receipts in one workspace, at most 100 at once", async () => {
  const other = await fixture("two");
  const { receipt, workspaceId } = await fixture();
  const old = new Date(Date.now() - 31 * 86400_000);
  await prisma.webhookDelivery.update({ where: other.where, data: { updatedAt: old } });
  await prisma.webhookDelivery.createMany({ data: [
    ...Array.from({ length: 101 }, () => ({ ...receipt, deliveryId: randomUUID(), updatedAt: old })),
    ...(["PENDING", "PROCESSING", "PROCESSED", "STALE", "CANCELLED"] as const).map(status =>
      ({ ...receipt, deliveryId: randomUUID(), updatedAt: old, status })),
  ] });
  expect(await cleanWebhookReceipts(workspaceId)).toBe(100);
  expect(await prisma.webhookDelivery.count()).toBe(108);
  expect(await cleanWebhookReceipts(workspaceId, true)).toBe(100);
  expect(await cleanWebhookReceipts(workspaceId, true)).toBe(4);
  expect(await prisma.webhookDelivery.count()).toBe(4);
  expect(await prisma.webhookDelivery.findUnique({ where: other.where })).not.toBeNull();
  expect(await prisma.repository.count()).toBe(2);
});
