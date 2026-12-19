import { expect, it, vi } from "vitest";
import { validWebhookSignature } from "@/lib/github/webhook";

vi.mock("server-only", () => ({}));

it("matches the published GitHub webhook validation test vector", () => {
  // https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries
  const signature = "sha256=757107ea0eb2509fc211221cce984b8a37570b6d7586c22c46f4379c8b043e17";
  expect(validWebhookSignature(Buffer.from("Hello, World!"), signature, "It's a Secret to Everybody")).toBe(true);
});
