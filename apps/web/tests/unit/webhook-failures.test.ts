import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { WebhookFailures } from "@/components/repositories/webhook-failures";

vi.mock("@/actions/repositories", () => ({ retryFailedWebhook: vi.fn() }));

const item = {
  id: "example", name: "fixture/demo", event: "Workflow run", reason: "Check permissions.",
  failedAt: new Date(0), retryAt: null, remaining: 2, linked: true, canRetry: true,
};

it("shows only permitted retry controls and accessible feedback", () => {
  const html = renderToStaticMarkup(createElement(WebhookFailures, { failures: [
    item, { ...item, id: "two", canRetry: false, remaining: 0 },
    { ...item, id: "three", canRetry: false, retryAt: new Date(120000) },
  ] }));
  expect(html.match(/Retry update/g)).toHaveLength(1);
  expect(html).toContain("Retry limit reached");
  expect(html).toContain("Retry after");
  expect(html).toContain('role="status"');
});

it("keeps a healthy repository dashboard free of recovery controls", () => {
  expect(renderToStaticMarkup(createElement(WebhookFailures, { failures: [] }))).toBe("");
});
