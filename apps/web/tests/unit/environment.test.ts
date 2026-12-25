import { generateKeyPairSync } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { validateEnvironment } from "@/lib/environment";

vi.mock("server-only", () => ({}));

const key = generateKeyPairSync("rsa", { modulusLength: 2048 })
  .privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const web = {
  AUTH_URL: "https://example.test",
  AUTH_SECRET: "x".repeat(32),
  AUTH_GITHUB_ID: "fixture-id",
  AUTH_GITHUB_SECRET: "fixture-secret",
  GITHUB_WEBHOOK_SECRET: "fixture-webhook",
};

beforeEach(() => {
  for (const [name, value] of Object.entries({
    DATABASE_URL: "postgresql://user:fixture-password@db.internal:5432/app",
    GITHUB_APP_ID: "123",
    GITHUB_APP_SLUG: "fixture",
    GITHUB_APP_CLIENT_ID: "fixture-client",
    GITHUB_APP_CLIENT_SECRET: "fixture-secret",
    GITHUB_APP_PRIVATE_KEY: key,
    ...web,
  })) vi.stubEnv(name, value);
  vi.stubEnv("DEPLOYGUARD_ML_URL", undefined);
  vi.stubEnv("DEPLOYGUARD_ML_TOKEN", undefined);
  vi.stubEnv("GEMINI_API_KEY", undefined);
});
afterEach(() => vi.unstubAllEnvs());

it("requires no AI credentials and keeps web credentials out of the worker", () => {
  validateEnvironment("web");
  for (const name of Object.keys(web)) vi.stubEnv(name, undefined);
  validateEnvironment("worker");
  expect(() => validateEnvironment("web")).toThrow(Object.keys(web).join(", "));
});

it.each(["http://example.test", "https://user:pass@example.test", "https://example.test/path",
  "https://example.test/?key=private", "invalid"])("rejects non-origin AUTH_URL %s", value => {
  vi.stubEnv("AUTH_URL", value);
  expect(() => validateEnvironment("web")).toThrow(/^Invalid web environment: AUTH_URL$/);
});

it("reports field names only for malformed secrets and URLs", () => {
  vi.stubEnv("DATABASE_URL", "mysql://user:secret@example.test/app");
  vi.stubEnv("AUTH_SECRET", "too-short");
  vi.stubEnv("GITHUB_WEBHOOK_SECRET", " ");
  expect(() => validateEnvironment("web")).toThrow(
    /^Invalid web environment: DATABASE_URL, AUTH_SECRET, GITHUB_WEBHOOK_SECRET$/,
  );
  expect(() => validateEnvironment("worker")).toThrow(/^Invalid worker environment: DATABASE_URL$/);
});

it("checks the signing key for both services", () => {
  vi.stubEnv("GITHUB_APP_PRIVATE_KEY", "invalid-material");
  for (const service of ["web", "worker"] as const) {
    expect(() => validateEnvironment(service)).toThrow("GITHUB_APP_PRIVATE_KEY");
  }
});

it("requires a valid ML pair only when the worker enables ML", () => {
  vi.stubEnv("DEPLOYGUARD_ML_URL", "https://ml.example.test");
  validateEnvironment("web");
  expect(() => validateEnvironment("worker")).toThrow("DEPLOYGUARD_ML_TOKEN");
  vi.stubEnv("DEPLOYGUARD_ML_TOKEN", "t".repeat(32));
  validateEnvironment("worker");
  vi.stubEnv("DEPLOYGUARD_ML_URL", undefined);
  expect(() => validateEnvironment("worker")).toThrow("DEPLOYGUARD_ML_URL");
});
