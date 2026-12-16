import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getGitHubAppConfig } from "@/lib/github/config";

vi.mock("server-only", () => ({}));

const pem = generateKeyPairSync("rsa", { modulusLength: 2048 })
  .privateKey.export({ type: "pkcs1", format: "pem" }).toString();

describe("GitHub App configuration", () => {
  beforeEach(() => {
    vi.stubEnv("GITHUB_APP_ID", "123");
    vi.stubEnv("GITHUB_APP_SLUG", "deployguard-dev");
    vi.stubEnv("GITHUB_APP_CLIENT_ID", "fixture-client");
    vi.stubEnv("GITHUB_APP_CLIENT_SECRET", "fixture-secret");
    vi.stubEnv("GITHUB_APP_PRIVATE_KEY", pem);
    vi.stubEnv("GITHUB_WEBHOOK_SECRET", undefined);
  });

  afterEach(() => { vi.unstubAllEnvs(); });

  it("loads a signing key without requiring webhook configuration", () => {
    expect(getGitHubAppConfig().privateKey.asymmetricKeyType).toBe("rsa");
  });

  it("accepts escaped newlines", () => {
    vi.stubEnv("GITHUB_APP_PRIVATE_KEY", pem.replace(/\n/g, "\\n"));
    expect(getGitHubAppConfig().privateKey.type).toBe("private");
  });

  it.each([
    ["GITHUB_APP_ID", "0"],
    ["GITHUB_APP_SLUG", "../other"],
    ["GITHUB_APP_CLIENT_ID", " "],
    ["GITHUB_APP_CLIENT_SECRET", undefined],
    ["GITHUB_APP_PRIVATE_KEY", "invalid-key-material"],
  ] as const)("rejects invalid %s without leaking values", (field, value) => {
    vi.stubEnv(field, value);
    expect(getGitHubAppConfig).toThrow(field);
    expect(getGitHubAppConfig).not.toThrow(/fixture-secret|invalid-key-material|BEGIN RSA/);
  });

  it("rejects a non-RSA signing key", () => {
    const key = generateKeyPairSync("ed25519").privateKey;
    vi.stubEnv("GITHUB_APP_PRIVATE_KEY", key.export({ type: "pkcs8", format: "pem" }).toString());
    expect(getGitHubAppConfig).toThrow("GITHUB_APP_PRIVATE_KEY");
  });
});
