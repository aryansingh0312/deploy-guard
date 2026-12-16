import "server-only";

import { sign } from "node:crypto";
import { z } from "zod";
import { getGitHubAppConfig } from "./config";

type Config = ReturnType<typeof getGitHubAppConfig>;

export class GitHubApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "GitHubApiError";
  }
}

function appJwt(config: Config) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" })).toString("base64url");
  const claims = Buffer.from(JSON.stringify({
    iss: config.clientId,
    iat: now - 60,
    exp: now + 540,
  })).toString("base64url");
  const input = header + "." + claims;
  const signature = sign("RSA-SHA256", Buffer.from(input), config.privateKey);
  return input + "." + signature.toString("base64url");
}

function responseError(response: Response) {
  const { status, headers } = response;
  const retry = headers.get("retry-after");
  const exhausted = headers.get("x-ratelimit-remaining") === "0";
  if (status === 429 || (status === 403 && (retry !== null || exhausted))) {
    const reset = Number(headers.get("x-ratelimit-reset"));
    const delay = retry !== null ? Number(retry)
      : exhausted ? reset - Math.floor(Date.now() / 1000) : 60;
    return new GitHubApiError("GitHub rate limit reached.", status,
      Number.isSafeInteger(delay) && delay > 0 ? delay : 60);
  }
  return new GitHubApiError("GitHub request failed (HTTP " + status + ").", status);
}

// Only these two fixed GitHub endpoints may receive an app JWT.
async function request(config: Config, installationId?: string): Promise<unknown> {
  const tokenRequest = installationId !== undefined;
  const url = tokenRequest
    ? "https://api.github.com/app/installations/" + installationId + "/access_tokens"
    : "https://api.github.com/app";
  const signal = AbortSignal.timeout(10_000);
  try {
    const response = await fetch(url, {
      method: tokenRequest ? "POST" : "GET",
      cache: "no-store",
      redirect: "error",
      signal,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: "Bearer " + appJwt(config),
        "User-Agent": "DeployGuard",
        "X-GitHub-Api-Version": "2026-03-10",
        ...(tokenRequest && { "Content-Type": "application/json" }),
      },
      body: tokenRequest ? JSON.stringify({
        permissions: { metadata: "read", actions: "read", pull_requests: "read" },
      }) : undefined,
    });
    if (!response.ok) throw responseError(response);
    return await response.json();
  } catch (error) {
    if (error instanceof GitHubApiError) throw error;
    if (signal.aborted) throw new GitHubApiError("GitHub request timed out.");
    if (error instanceof SyntaxError) throw new GitHubApiError("Invalid JSON from GitHub.");
    throw new GitHubApiError("Unable to complete GitHub request.");
  }
}

export async function verifyGitHubApp() {
  const config = getGitHubAppConfig();
  const result = z.object({
    id: z.int().positive(),
    slug: z.string().min(1),
  }).safeParse(await request(config));
  if (!result.success) throw new GitHubApiError("Invalid GitHub App response.");
  if (String(result.data.id) !== config.appId || result.data.slug !== config.slug) {
    throw new GitHubApiError("GitHub App identity differs from the configured ID or slug.");
  }
}

// The caller supplies a local binding ID. Never accept an external installation ID here.
export async function createInstallationToken(workspaceId: string, bindingId: string) {
  // Keep session and database dependencies out of the standalone app verification CLI.
  const { getActiveInstallation } = await import("@/lib/dal/github-installations");
  const installation = await getActiveInstallation(workspaceId, bindingId);
  if (!installation || !/^[1-9][0-9]*$/.test(installation.installationId)) {
    throw new GitHubApiError("Active GitHub installation unavailable.");
  }

  const result = z.object({
    token: z.string().regex(/^\S+$/),
    expires_at: z.iso.datetime({ offset: true }),
  }).safeParse(await request(getGitHubAppConfig(), installation.installationId));
  if (!result.success || Date.parse(result.data.expires_at) <= Date.now()) {
    throw new GitHubApiError("Invalid or expired GitHub installation token.");
  }
  return { token: result.data.token, expiresAt: new Date(result.data.expires_at) };
}
