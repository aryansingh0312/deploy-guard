import { createHmac } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { parseDeliveryList, readAppDeliveries } from "@/lib/github/client";
import { recoverWorkflows } from "@/lib/services/recover-workflows";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/github/client", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/github/client")>(), readAppDeliveries: vi.fn(),
}));
const db = vi.hoisted(() => ({ known: vi.fn(), connected: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: {
  webhookDelivery: { findUnique: db.known }, repository: { findFirst: db.connected },
} }));

const item = {
  guid: "01020304-0506-4789-8012-345678901234", id: "3861267405107912701",
  event: "workflow_run", action: "completed", status_code: 502,
  repository_id: 42, installation_id: 12, delivered_at: new Date().toISOString(),
};
const payload = {
  installation: { id: 12 }, repository: { id: 42, owner: { id: 9 } }, action: "completed",
  workflow_run: { id: 77, repository: { id: 42 }, run_attempt: 1, updated_at: item.delivered_at },
};
const signature = "sha256=" + createHmac("sha256", "fixture").update(JSON.stringify(payload)).digest("hex");
const headers = { "X-GitHub-Delivery": item.guid, "X-GitHub-Event": item.event,
  "X-Hub-Signature-256": signature, Authorization: "never-forward" };
const api = vi.mocked(readAppDeliveries);
const post = vi.fn();
beforeEach(() => {
  db.known.mockResolvedValue(null);
  db.connected.mockResolvedValue({ id: "repo" });
  vi.stubGlobal("fetch", post.mockResolvedValue(new Response(null, { status: 204 })));
  api.mockReset().mockResolvedValueOnce([item]);
});
afterEach(() => vi.unstubAllGlobals());

it("retains decimal delivery IDs beyond JS safe integer precision", () => {
  expect(parseDeliveryList('[{"id":3861267405107912701}]')).toEqual([{ id: item.id }]);
});

it("passes only verified headers and matching bytes to the fixed local handler", async () => {
  api.mockResolvedValueOnce({ guid: item.guid, request: { headers, payload } });
  expect(await recoverWorkflows("fixture")).toEqual({ attempted: 1, accepted: 1 });
  expect(api).toHaveBeenLastCalledWith(item.id);
  expect(post).toHaveBeenCalledWith("http://127.0.0.1:3000/api/webhooks/github", expect.objectContaining({
    body: JSON.stringify(payload), redirect: "error", method: "POST",
    headers: { "x-github-event": item.event, "x-github-delivery": item.guid,
      "content-type": "application/json", "x-hub-signature-256": signature },
  }));
});

it("refuses altered payloads, changed identifiers and missing signatures", async () => {
  for (const request of [
    { headers, payload: { ...payload, extra: true } },
    { headers: { ...headers, "X-GitHub-Delivery": "other" }, payload },
    { headers: {}, payload },
  ]) {
    api.mockReset().mockResolvedValueOnce([item]).mockResolvedValueOnce({ guid: item.guid, request });
    expect(await recoverWorkflows("fixture")).toEqual({ attempted: 1, accepted: 0 });
  }
  expect(post).not.toHaveBeenCalled();
});

it("skips recorded, unbound, successful, stale and unrelated deliveries", async () => {
  db.known.mockResolvedValueOnce({ deliveryId: item.guid });
  db.connected.mockResolvedValue(null);
  api.mockReset().mockResolvedValueOnce([item, item, { ...item, status_code: 204 },
    { ...item, delivered_at: "2020-01-01T00:00:00Z" }, { ...item, event: "pull_request" }]);
  expect(await recoverWorkflows("fixture")).toEqual({ attempted: 0, accepted: 0 });
  expect(api).toHaveBeenCalledTimes(1);
  expect(db.known).toHaveBeenCalledTimes(2);
  expect(post).not.toHaveBeenCalled();
});
