import "server-only";

import { sign } from "node:crypto";
import { z } from "zod";
import { getGitHubAppConfig } from "./config";
import { readJobSignals } from "./job-logs";

type Config = ReturnType<typeof getGitHubAppConfig>;

export class GitHubApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly retryAfterSeconds?: number,
    readonly transient = false,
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
  return new GitHubApiError("GitHub request failed (HTTP " + status + ").", status,
    undefined, [408, 500, 502, 503, 504].includes(status));
}

type AppPath = "/app" | `/app/installations/${string}` | `/app/installations?per_page=100&page=${number}`;

async function request(config: Config, path: AppPath, metadataOnly = false, repositoryId?: number): Promise<unknown> {
  const tokenRequest = path.endsWith("/access_tokens");
  return fetchJson("https://api.github.com" + path, {
    method: tokenRequest ? "POST" : "GET",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + appJwt(config),
      "User-Agent": "DeployGuard",
      "X-GitHub-Api-Version": "2026-03-10",
      ...(tokenRequest && { "Content-Type": "application/json" }),
    },
    body: tokenRequest ? JSON.stringify({
      ...(repositoryId === undefined ? {} : { repository_ids: [repositoryId] }),
      permissions: metadataOnly
        ? { metadata: "read" }
        : { metadata: "read", actions: "read", pull_requests: "read" },
    }) : undefined,
  });
}

// Delivery IDs exceed Number.MAX_SAFE_INTEGER. Preserve their decimal spelling
// from the list response without changing numeric fields inside signed payloads.
export async function readAppDeliveries(id?: string) {
  if (id !== undefined && !/^[1-9]\d{0,19}$/.test(id)) throw new Error("Invalid delivery ID");
  const suffix = id === undefined ? "?per_page=30" : "/" + id;
  return fetchJson("https://api.github.com/app/hook/deliveries" + suffix, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + appJwt(getGitHubAppConfig()),
      "User-Agent": "DeployGuard",
      "X-GitHub-Api-Version": "2026-03-10",
    },
  }, 2 * 1024 * 1024, id === undefined ? parseDeliveryList : undefined);
}

export function parseDeliveryList(text: string): unknown {
  return JSON.parse(text, (key: string, value: unknown, context?: { source?: string }) =>
    key === "id" && typeof value === "number" ? context?.source : value);
}

async function fetchJson(url: string, init: RequestInit, maxBytes?: number,
  parse: (text: string) => unknown = JSON.parse): Promise<unknown> {
  const signal = AbortSignal.timeout(10_000);
  try {
    const response = await fetch(url, {
      ...init, cache: "no-store", redirect: "error", signal,
    });
    if (!response.ok) throw responseError(response);
    if (maxBytes === undefined) return await response.json();
    const reader = response.body?.getReader();
    if (!reader) throw new GitHubApiError("Missing GitHub response.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel();
          throw new GitHubApiError("GitHub response too large.");
        }
        chunks.push(value);
      }
      return parse(Buffer.concat(chunks, size).toString("utf8"));
    } finally {
      reader.releaseLock();
    }
  } catch (error) {
    if (error instanceof GitHubApiError) throw error;
    if (signal.aborted) throw new GitHubApiError("GitHub request timed out.", undefined, undefined, true);
    if (error instanceof SyntaxError) throw new GitHubApiError("Invalid JSON from GitHub.");
    throw new GitHubApiError("Unable to complete GitHub request.", undefined, undefined, true);
  }
}

const gitHubId = z.int().positive().transform(String);
const installationSchema = z.object({
  id: gitHubId,
  app_id: gitHubId,
  account: z.object({ id: gitHubId, login: z.string().min(1), type: z.literal("User") }),
  target_type: z.literal("User"),
  suspended_at: z.null(),
});

export async function verifyPersonalInstallation(input: {
  code: string;
  verifier: string;
  redirectUri: string;
  installationId: string;
  providerAccountId: string;
}) {
  const config = getGitHubAppConfig();
  const exchange = await fetchJson("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json" },
    body: new URLSearchParams({
      client_id: config.clientId, client_secret: config.clientSecret,
      code: input.code, code_verifier: input.verifier, redirect_uri: input.redirectUri,
    }),
  });
  const token = z.object({ access_token: z.string().regex(/^\S+$/) }).safeParse(exchange);
  if (!token.success) throw new GitHubApiError("GitHub authorization failed.");

  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer " + token.data.access_token,
    "User-Agent": "DeployGuard",
    "X-GitHub-Api-Version": "2026-03-10",
  };
  const user = z.object({ id: gitHubId }).safeParse(
    await fetchJson("https://api.github.com/user", { headers }),
  );
  if (!user.success || user.data.id !== input.providerAccountId) {
    throw new GitHubApiError("GitHub identity mismatch.");
  }

  // Only inspect this app's installations accessible to the authorizing user.
  const pageSchema = z.object({ installations: z.array(z.unknown()) });
  for (let page = 1; page <= 10; page++) {
    const result = pageSchema.safeParse(await fetchJson(
      "https://api.github.com/user/installations?per_page=100&page=" + page, { headers },
    ));
    if (!result.success) break;
    for (const entry of result.data.installations) {
      const parsed = installationSchema.safeParse(entry);
      if (!parsed.success) continue;
      const item = parsed.data;
      if (item.id === input.installationId && item.app_id === config.appId &&
          item.account.id === user.data.id) {
        return { accountId: item.account.id, accountLogin: item.account.login };
      }
    }
    if (result.data.installations.length < 100) break;
  }
  throw new GitHubApiError("Personal GitHub installation unavailable.");
}

export async function verifyGitHubApp() {
  const config = getGitHubAppConfig();
  const result = z.object({
    id: z.int().positive(),
    slug: z.string().min(1),
  }).safeParse(await request(config, "/app"));
  if (!result.success) throw new GitHubApiError("Invalid GitHub App response.");
  if (String(result.data.id) !== config.appId || result.data.slug !== config.slug) {
    throw new GitHubApiError("GitHub App identity differs from the configured ID or slug.");
  }
}

const statusSchema = installationSchema.extend({
  suspended_at: z.iso.datetime({ offset: true }).nullable(),
});

// A missing resource can also mean incorrect credentials. Require a verified app
// and a complete, consistent list before treating absence as revocation.
async function confirmRemoval(config: Config, installationId: string) {
  await verifyGitHubApp();
  const schema = z.array(z.object({ id: gitHubId, app_id: gitHubId })).max(100);
  for (let page = 1; page <= 10; page++) {
    const result = schema.safeParse(await request(config, `/app/installations?per_page=100&page=${page}`));
    if (!result.success || result.data.some((item) =>
      item.id === installationId || item.app_id !== config.appId
    )) break;
    if (result.data.length < 100) return;
  }
  throw new GitHubApiError("Could not confirm installation removal.");
}

export async function checkInstallationAccess(binding: { installationId: string; accountId: string }) {
  const config = getGitHubAppConfig();
  if (!/^[1-9][0-9]*$/.test(binding.installationId)) {
    throw new GitHubApiError("Active GitHub installation unavailable.");
  }
  let response: unknown;
  try {
    response = await request(config, `/app/installations/${binding.installationId}`);
  } catch (error) {
    if (!(error instanceof GitHubApiError) || error.status !== 404) throw error;
    await confirmRemoval(config, binding.installationId);
    return "REVOKED" as const;
  }
  const parsed = statusSchema.safeParse(response);
  if (!parsed.success || parsed.data.id !== binding.installationId ||
      parsed.data.app_id !== config.appId || parsed.data.account.id !== binding.accountId) {
    throw new GitHubApiError("GitHub installation identity mismatch.");
  }
  return parsed.data.suspended_at === null ? "ACTIVE" as const : "SUSPENDED" as const;
}

// The caller supplies a local binding ID. Never accept an external installation ID here.
export async function createInstallationToken(workspaceId: string, bindingId: string, metadataOnly = false, repositoryId?: number) {
  // Keep session and database dependencies out of the standalone app verification CLI.
  const { getActiveInstallation } = await import("@/lib/dal/github-installations");
  const installation = await getActiveInstallation(workspaceId, bindingId);
  if (!installation || await checkInstallationAccess(installation) !== "ACTIVE") {
    throw new GitHubApiError("Active GitHub installation unavailable.");
  }

  // A local revocation may have happened during the network round trip.
  const current = await getActiveInstallation(workspaceId, bindingId);
  if (!current || current.installationId !== installation.installationId ||
      current.accountId !== installation.accountId) {
    throw new GitHubApiError("Active GitHub installation unavailable.");
  }

  return mintToken(installation.installationId, metadataOnly, repositoryId);
}

async function mintToken(installationId: string, metadataOnly: boolean, repositoryId?: number) {
  const result = z.object({
    token: z.string().regex(/^\S+$/),
    expires_at: z.iso.datetime({ offset: true }),
  }).safeParse(await request(getGitHubAppConfig(),
    `/app/installations/${installationId}/access_tokens`, metadataOnly, repositoryId));
  if (!result.success || Date.parse(result.data.expires_at) <= Date.now()) {
    throw new GitHubApiError("Invalid or expired GitHub installation token.");
  }
  return { token: result.data.token, expiresAt: new Date(result.data.expires_at) };
}

export const repositoryPageSize = 25;

export async function getRepositoryReader(workspaceId: string, bindingId: string, githubId: string, ownerId: string,
  retryRead: (load: () => Promise<unknown>) => Promise<unknown>) {
  const id = z.int().positive().parse(Number(githubId));
  const { token } = await createInstallationToken(workspaceId, bindingId, false, id);
  return repositoryReader(token, githubId, ownerId, retryRead);
}

async function repositoryReader(token: string, githubId: string, ownerId: string,
  retryRead: (load: () => Promise<unknown>) => Promise<unknown>) {
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer " + token,
    "User-Agent": "DeployGuard",
    "X-GitHub-Api-Version": "2026-03-10",
  };
  const result = repositoryPage.parse(await retryRead(() =>
    fetchJson("https://api.github.com/installation/repositories", { headers })));
  const repo = result.repositories[0];
  if (result.total_count !== 1 || !repo || repo.id !== githubId || repo.owner.id !== ownerId ||
      !/^[\w-]+\/[\w.-]+$/.test(repo.full_name) || ["..", "."].includes(repo.name) ||
      repo.full_name.split("/")[1] !== repo.name) {
    throw new GitHubApiError("Repository access changed.");
  }
  return {
    metadata: { name: repo.name, fullName: repo.full_name, description: repo.description,
      defaultBranch: repo.default_branch, isPrivate: repo.private },
    read: (path: string, maxBytes?: number) => retryRead(() =>
      fetchJson("https://api.github.com/repos/" + repo.full_name + path, { headers }, maxBytes)),
    readJobSignals: (jobId: string) => readJobSignals(repo.full_name, jobId, headers),
  };
}

const repositoryPage = z.object({
  total_count: z.int().nonnegative(),
  repositories: z.array(z.object({
    id: gitHubId,
    owner: z.object({ id: gitHubId }),
    name: z.string().min(1),
    full_name: z.string().min(1),
    description: z.string().nullable(),
    default_branch: z.string().min(1),
    private: z.boolean(),
  })).max(repositoryPageSize),
});

export async function listInstallationRepositories(workspaceId: string, bindingId: string, page: number) {
  if (!Number.isSafeInteger(page) || page < 1) throw new GitHubApiError("Invalid repository page.");
  const { token } = await createInstallationToken(workspaceId, bindingId, true);
  return repositoryPageForToken(token, page);
}

async function repositoryPageForToken(token: string, page: number) {
  const url = new URL("https://api.github.com/installation/repositories");
  url.searchParams.set("per_page", String(repositoryPageSize));
  url.searchParams.set("page", String(page));
  const result = repositoryPage.safeParse(await fetchJson(url.href, {
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "User-Agent": "DeployGuard",
      "X-GitHub-Api-Version": "2026-03-10",
    },
  }));
  if (!result.success) throw new GitHubApiError("Invalid GitHub repository response.");
  return {
    total: result.data.total_count,
    repositories: result.data.repositories.map((repo) => ({
      githubId: repo.id,
      ownerId: repo.owner.id,
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description,
      defaultBranch: repo.default_branch,
      isPrivate: repo.private,
    })),
  };
}

// Worker authorization comes from a leased, verified receipt, never a browser-supplied ID.
export async function deliveryAccess(deliveryId: string, attempts: number) {
  const { prisma } = await import("@/lib/prisma");
  const job = await prisma.webhookDelivery.findUnique({
    where: { deliveryId, attempts, status: "PROCESSING", availableAt: { gt: new Date() } },
    select: {
      event: true, repositoryId: true,
      repository: { select: { githubId: true, workspaceId: true, githubInstallationId: true, updatedAt: true } },
      installation: { select: { id: true, workspaceId: true, accountId: true, accountType: true,
        installationId: true, status: true, updatedAt: true } },
    },
  });
  if (!job) return null;
  const { installation: binding, repository } = job;
  if (binding.accountType !== "USER" || binding.status === "REVOKED") return null;
  const lifecycle = job.event === "installation" || job.event === "installation_repositories";
  if (lifecycle) {
    if (job.repositoryId !== null) return null;
  } else {
    if (job.event !== "pull_request" && job.event !== "workflow_run") return null;
    if (!repository || repository.workspaceId !== binding.workspaceId ||
        repository.githubInstallationId !== binding.id || binding.status !== "ACTIVE") return null;
  }
  const status = await checkInstallationAccess(binding);
  if (status !== "ACTIVE") return { kind: "inactive", binding, status } as const;

  const valid = await prisma.webhookDelivery.findUnique({
    where: { deliveryId, attempts, status: "PROCESSING", availableAt: { gt: new Date() },
      installation: { id: binding.id, updatedAt: binding.updatedAt },
      ...(repository && { repository: { githubInstallationId: binding.id, githubId: repository.githubId } }) },
    select: { deliveryId: true },
  });
  if (!valid) throw new GitHubApiError("Delivery access changed.", undefined, undefined, true);
  if (repository) {
    const { token } = await mintToken(binding.installationId, false, z.int().positive().parse(Number(repository.githubId)));
    const reader = await repositoryReader(token, repository.githubId, binding.accountId, load => load());
    return { kind: "repository", binding, reader, githubId: repository.githubId, updatedAt: repository.updatedAt } as const;
  }

  // Only a complete, consistent list can justify unlinking a repository.
  const { token } = await mintToken(binding.installationId, true);
  const ids = new Set<string>();
  let total: number | undefined;
  for (let page = 1; page <= 10; page++) {
    const result = await repositoryPageForToken(token, page);
    total ??= result.total;
    if (total !== result.total || result.repositories.some(r => r.ownerId !== binding.accountId)) break;
    for (const repo of result.repositories) {
      if (ids.has(repo.githubId)) throw new GitHubApiError("Inconsistent repository grants.");
      ids.add(repo.githubId);
    }
    if (ids.size === total) return { kind: "grants", binding, ids: [...ids] } as const;
    if (result.repositories.length < repositoryPageSize) break;
  }
  throw new GitHubApiError("Incomplete repository grants.");
}
