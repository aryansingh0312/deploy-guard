import { afterEach, expect, it, vi } from "vitest";
import config from "../../next.config";

afterEach(() => vi.unstubAllEnvs());

async function readHeaders(mode: "production" | "development") {
  vi.stubEnv("NODE_ENV", mode);
  if (!config.headers) throw new Error("Missing Next.js header rules");
  const rules = await config.headers();
  expect(rules).toHaveLength(1);
  expect(rules[0].source).toBe("/:path*");
  const headers = new Headers();
  for (const { key, value } of rules[0].headers) headers.append(key, value);
  return headers;
}

it("applies security headers across production routes and permits GitHub sign-in", async () => {
  const headers = await readHeaders("production");
  expect(config.poweredByHeader).toBe(false);
  expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(headers.get("X-Frame-Options")).toBe("DENY");
  expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  expect(headers.get("Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
  expect(headers.get("Strict-Transport-Security")).toBe("max-age=86400");
  const policy = headers.get("Content-Security-Policy")?.split("; ");
  expect(policy).toEqual(expect.arrayContaining([
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self' https://github.com",
    "img-src 'self' data: https://avatars.githubusercontent.com",
  ]));
});

it("keeps local HTTP and Next.js development tooling usable", async () => {
  const headers = await readHeaders("development");
  expect(headers.has("Strict-Transport-Security")).toBe(false);
  expect(headers.has("Content-Security-Policy")).toBe(false);
});
