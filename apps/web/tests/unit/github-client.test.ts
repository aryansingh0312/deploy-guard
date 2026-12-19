import { generateKeyPairSync, verify } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInstallationToken, verifyGitHubApp } from "@/lib/github/client";
import { getGitHubAppConfig } from "@/lib/github/config";
import { getActiveInstallation } from "@/lib/dal/github-installations";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/github/config", () => ({ getGitHubAppConfig: vi.fn() }));
vi.mock("@/lib/dal/github-installations", () => ({ getActiveInstallation: vi.fn() }));

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const http = vi.fn<typeof fetch>();
const app = { id: 123, slug: "fixture" };
const binding = { installationId: "789", accountId: "456", accountLogin: "example" };
const active = {
  id: 789, app_id: 123, target_type: "User", suspended_at: null,
  account: { id: 456, login: "example", type: "User" },
};

beforeEach(() => {
  vi.stubGlobal("fetch", http);
  vi.mocked(getGitHubAppConfig).mockReturnValue({
    appId: String(app.id), slug: app.slug, privateKey,
    clientId: "fixture-id", clientSecret: "unused",
  });
  vi.mocked(getActiveInstallation).mockResolvedValue(binding);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("GitHub App requests", () => {
  it("signs a short-lived RS256 JWT and verifies the configured identity", async () => {
    http.mockResolvedValueOnce(Response.json(app));
    const now = Math.floor(Date.now() / 1000);
    await verifyGitHubApp();
    const [url, options] = http.mock.calls[0];
    expect(url).toBe("https://api.github.com/app");
    expect(options).toMatchObject({ method: "GET", cache: "no-store", redirect: "error" });
    const auth = new Headers(options?.headers).get("Authorization") ?? "";
    const [header, claims, signature] = auth.slice(7).split(".");
    expect(auth.startsWith("Bearer ")).toBe(true);
    expect(JSON.parse(Buffer.from(header, "base64url").toString()).alg).toBe("RS256");
    const payload = JSON.parse(Buffer.from(claims, "base64url").toString());
    expect(payload.iss).toBe("fixture-id");
    expect(payload.iat).toBeGreaterThanOrEqual(now - 60);
    expect(payload.iat).toBeLessThan(now);
    expect(payload.exp - payload.iat).toBe(600);
    expect(verify("RSA-SHA256", Buffer.from(header + "." + claims),
      publicKey, Buffer.from(signature, "base64url"))).toBe(true);
  });

  it.each([{ ...app, slug: "wrong" }, { ...app, id: 456 }, {}])(
    "rejects unexpected app identity %j", async (response) => {
      http.mockResolvedValueOnce(Response.json(response));
      await expect(verifyGitHubApp()).rejects.toThrow(/identity|Invalid/);
    });

  it("uses only the authorized binding for a read-only token", async () => {
    const expiry = new Date(Date.now() + 3600000);
    http.mockResolvedValueOnce(Response.json(active))
      .mockResolvedValueOnce(Response.json({ token: "fixture", expires_at: expiry.toISOString() }));
    expect(await createInstallationToken("workspace", "local")).toEqual({
      token: "fixture", expiresAt: expiry,
    });
    expect(getActiveInstallation).toHaveBeenCalledWith("workspace", "local");
    const [url, options] = http.mock.calls[1];
    expect(url).toBe("https://api.github.com/app/installations/789/access_tokens");
    expect(options?.method).toBe("POST");
    expect(JSON.parse(String(options?.body))).toEqual({
      permissions: { metadata: "read", actions: "read", pull_requests: "read" },
    });
  });

  it.each([null, { ...binding, installationId: "../other" }])(
    "blocks absent or malformed bindings before making a request", async (value) => {
      vi.mocked(getActiveInstallation).mockResolvedValueOnce(value);
      await expect(createInstallationToken("a", "b")).rejects.toThrow("unavailable");
      expect(http).not.toHaveBeenCalled();
    });

  it("preserves permission denial", async () => {
    vi.mocked(getActiveInstallation).mockRejectedValueOnce(new Error("Forbidden"));
    await expect(createInstallationToken("a", "b")).rejects.toThrow("Forbidden");
    expect(http).not.toHaveBeenCalled();
  });

  it.each([{}, { token: "sensitive", expires_at: "2000-01-01T00:00:00Z" }])(
    "rejects malformed and expired tokens", async (response) => {
      http.mockResolvedValueOnce(Response.json(active)).mockResolvedValueOnce(Response.json(response));
      await expect(createInstallationToken("a", "b")).rejects.toThrow("Invalid or expired");
    });

  it.each([401, 403, 404, 500])("sanitizes HTTP %i errors", async (status) => {
    http.mockResolvedValueOnce(new Response("sensitive", { status }));
    await expect(verifyGitHubApp()).rejects.toMatchObject({
      status, message: "GitHub request failed (HTTP " + status + ").",
    });
  });

  it("reports Retry-After without replaying the request", async () => {
    http.mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "42" } }));
    await expect(verifyGitHubApp()).rejects.toMatchObject({ retryAfterSeconds: 42 });
    expect(http).toHaveBeenCalledTimes(1);
  });

  it("uses the primary rate limit reset time", async () => {
    vi.spyOn(Date, "now").mockReturnValue(100000);
    http.mockResolvedValueOnce(new Response(null, { status: 403, headers: {
      "x-ratelimit-remaining": "0", "x-ratelimit-reset": "190",
    } }));
    await expect(verifyGitHubApp()).rejects.toMatchObject({ retryAfterSeconds: 90 });
  });

  it("handles timeouts without exposing transport details", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    http.mockRejectedValueOnce(new Error("sensitive"));
    await expect(verifyGitHubApp()).rejects.toThrow("GitHub request timed out.");
  });

  it("discards invalid response bodies", async () => {
    http.mockResolvedValueOnce(new Response("sensitive"));
    await expect(verifyGitHubApp()).rejects.toThrow("Invalid JSON from GitHub.");
  });
});
