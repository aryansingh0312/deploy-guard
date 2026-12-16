import "server-only";

import { createPrivateKey } from "node:crypto";
import { z } from "zod";

export function githubCallbackUri() {
  const url = new URL(process.env.AUTH_URL ?? "");
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new Error("Invalid AUTH_URL origin.");
  }
  return url.origin + "/api/github/authorize/callback";
}

const appSchema = z.object({
  GITHUB_APP_ID: z.string().regex(/^[1-9]\d*$/),
  GITHUB_APP_SLUG: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  GITHUB_APP_CLIENT_ID: z.string().trim().min(1),
  GITHUB_APP_CLIENT_SECRET: z.string().trim().min(1),
  GITHUB_APP_PRIVATE_KEY: z.string().trim().min(1),
});

function parseSigningKey(pem: string) {
  try {
    const key = createPrivateKey(pem.replace(/\\n/g, "\n"));
    if (key.asymmetricKeyType === "rsa") return key;
  } catch {
    // Never forward crypto diagnostics or key material to logs.
  }
  throw new Error("Invalid GITHUB_APP_PRIVATE_KEY. Expected an RSA private key.");
}

export function getGitHubAppConfig() {
  const result = appSchema.safeParse(process.env);
  if (!result.success) {
    const fields = result.error.issues.map((issue) => issue.path[0]);
    throw new Error("Missing or invalid GitHub App settings: " + fields.join(", "));
  }

  const env = result.data;
  return {
    appId: env.GITHUB_APP_ID,
    slug: env.GITHUB_APP_SLUG,
    clientId: env.GITHUB_APP_CLIENT_ID,
    clientSecret: env.GITHUB_APP_CLIENT_SECRET,
    privateKey: parseSigningKey(env.GITHUB_APP_PRIVATE_KEY),
  };
}
