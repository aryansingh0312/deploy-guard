import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { z } from "zod";
import { requireWorkspacePermission } from "@/lib/dal/workspaces";
import { UnauthorizedError, ValidationError } from "@/lib/errors";
import { getGitHubAppConfig } from "@/lib/github/config";
import { prisma } from "@/lib/prisma";

const stateSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const lifetimeMs = 10 * 60 * 1000;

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

// J5 must independently verify GitHub-side authority before binding an installation.
export async function consumeInstallationState(workspaceId: string, input: unknown) {
  const parsed = stateSchema.safeParse(input);
  if (!parsed.success) throw new ValidationError("Invalid or expired installation state.");

  const { session, membership } = await installationContext(workspaceId);
  // A separate read followed by a delete would let two requests pass the check.
  const { count } = await prisma.gitHubInstallationState.deleteMany({
    where: {
      sessionId: session.id,
      membershipId: membership.id,
      stateHash: hashState(parsed.data),
      expiresAt: { gt: new Date() },
    },
  });
  if (count !== 1) throw new ValidationError("Invalid or expired installation state.");
}
