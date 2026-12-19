import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { ConflictError, ForbiddenError, UnauthorizedError, ValidationError } from "@/lib/errors";
import { getGitHubAppConfig, githubCallbackUri } from "@/lib/github/config";
import { checkInstallationAccess, verifyPersonalInstallation } from "@/lib/github/client";
import { getCurrentPersonalInstallation } from "@/lib/dal/github-installations";
import { hasPermission } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const stateSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const lifetimeMs = 10 * 60 * 1000;

export async function refreshInstallationAccess(workspaceId: string) {
  const member = await requireWorkspacePermission(workspaceId, "repository:connect");
  const binding = await getCurrentPersonalInstallation(workspaceId);
  if (!binding || binding.status === "REVOKED") {
    throw new ConflictError("No installation available to verify.");
  }

  const status = await checkInstallationAccess(binding);
  // Compare the version we inspected, so a delayed result cannot undo a newer decision.
  await prisma.$transaction(async tx => {
    const result = await tx.gitHubInstallation.updateMany({
      where: {
        workspaceId, id: binding.id, status: binding.status, updatedAt: binding.updatedAt,
        workspace: { memberships: { some: {
          id: member.id, userId: member.userId, role: member.role,
        } } },
      },
      data: { status, lastVerifiedAt: new Date() },
    });
    if (result.count !== 1) throw new ConflictError("Installation or permissions changed.");
    if (status === "REVOKED") {
      await tx.webhookDelivery.updateMany({
        where: { installationId: binding.installationId, repository: { workspaceId }, status: "PENDING" },
        data: { status: "CANCELLED" },
      });
    }
  });
  return status;
}

function hashState(state: string) {
  return createHash("sha256").update(state).digest("hex");
}

async function installationContext(workspaceId: string) {
  const membership = await requireWorkspacePermission(workspaceId, "repository:connect");

  // Auth.js database sessions use one opaque cookie. Reject ambiguous cookies.
  const candidates = (await cookies()).getAll().filter(({ name }) =>
    name === "authjs.session-token" || name === "__Secure-authjs.session-token"
  );
  if (candidates.length !== 1 || !candidates[0].value) throw new UnauthorizedError();

  const session = await prisma.session.findUnique({
    where: {
      sessionToken: candidates[0].value,
      userId: membership.userId,
      expires: { gt: new Date() },
    },
    select: { id: true, expires: true },
  });
  if (!session) throw new UnauthorizedError();

  return { session, membership };
}

export async function createInstallationUrl(workspaceId: string) {
  const { session, membership } = await installationContext(workspaceId);
  const { slug } = getGitHubAppConfig();
  const url = new URL("https://github.com/apps/" + slug + "/installations/new");
  const state = randomBytes(32).toString("base64url");
  const data = {
    pendingInstallationId: null,
    codeVerifier: null,
    membershipId: membership.id,
    stateHash: hashState(state),
    expiresAt: new Date(Math.min(session.expires.getTime(), Date.now() + lifetimeMs)),
  };

  await prisma.gitHubInstallationState.upsert({
    where: { sessionId: session.id },
    create: { sessionId: session.id, ...data },
    update: data,
  });
  url.searchParams.set("state", state);
  return url.href;
}

export async function beginGitHubAuthorization(workspaceId: string, input: unknown, id: unknown) {
  const parsed = stateSchema.safeParse(input);
  const candidate = z.string().regex(/^[1-9][0-9]{0,18}$/).safeParse(id);
  if (!parsed.success || !candidate.success) throw new ValidationError("Invalid or expired installation state.");

  const { session, membership } = await installationContext(workspaceId);
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const authorize = new URL("https://github.com/login/oauth/authorize");
  authorize.search = new URLSearchParams({
    client_id: getGitHubAppConfig().clientId,
    redirect_uri: githubCallbackUri(),
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();

  // Rotate in place so a replay cannot replace a newer attempt or extend the deadline.
  const { count } = await prisma.gitHubInstallationState.updateMany({
    where: {
      sessionId: session.id,
      membershipId: membership.id,
      stateHash: hashState(parsed.data),
      pendingInstallationId: null,
      expiresAt: { gt: new Date() },
    },
    data: { stateHash: hashState(state), pendingInstallationId: candidate.data, codeVerifier: verifier },
  });
  if (count !== 1) throw new ValidationError("Invalid or expired installation state.");
  return authorize.href;
}

export async function finishGitHubAuthorization(workspaceId: string, input: unknown, code: unknown) {
  const state = stateSchema.safeParse(input);
  const grant = z.string().min(1).max(512).regex(/^[A-Za-z0-9_-]+$/).safeParse(code);
  if (!state.success || !grant.success) throw new ValidationError("Invalid authorization request.");
  const { session, membership } = await installationContext(workspaceId);
  const where = {
    sessionId: session.id, membershipId: membership.id,
    stateHash: hashState(state.data), expiresAt: { gt: new Date() },
    pendingInstallationId: { not: null },
  };
  const pending = await prisma.gitHubInstallationState.findUnique({ where });
  if (!pending?.pendingInstallationId || !pending.codeVerifier) {
    throw new ValidationError("Invalid or expired authorization state.");
  }
  // Only the winner may exchange the code. Never hold a DB transaction across HTTP.
  const consumed = await prisma.gitHubInstallationState.deleteMany({ where });
  if (consumed.count !== 1) throw new ValidationError("Invalid or expired authorization state.");
  const installationId = pending.pendingInstallationId;
  const userId = membership.userId;
  const account = await prisma.account.findFirst({
    where: { userId, provider: "github" },
    select: { id: true, providerAccountId: true },
  });
  if (!account) throw new ForbiddenError();
  const verified = await verifyPersonalInstallation({
    code: grant.data, verifier: pending.codeVerifier, redirectUri: githubCallbackUri(),
    installationId, providerAccountId: account.providerAccountId,
  });

  await prisma.$transaction(async (tx) => {
    const now = new Date();
    const current = await tx.membership.findFirst({
      where: {
        id: membership.id, userId, workspaceId,
        workspace: { personalOwnerId: userId },
        user: {
          sessions: { some: { id: session.id, expires: { gt: now } } },
          accounts: { some: { id: account.id, provider: "github", providerAccountId: verified.accountId } },
        },
      },
      select: { role: true },
    });
    if (!current || !hasPermission(current.role, "repository:connect") || pending.expiresAt <= now) {
      throw new ForbiddenError();
    }
    // A concurrent claim can win the unique index. Never move or reactivate its row.
    await tx.gitHubInstallation.createMany({
      data: { workspaceId, installationId, ...verified, accountType: "USER", status: "ACTIVE", lastVerifiedAt: now },
      skipDuplicates: true,
    });
    const updated = await tx.gitHubInstallation.updateMany({
      where: { workspaceId, installationId, accountId: verified.accountId, accountType: "USER", status: "ACTIVE" },
      data: { accountLogin: verified.accountLogin, lastVerifiedAt: now },
    });
    if (updated.count !== 1) throw new ConflictError("Installation unavailable.");
  });
}
