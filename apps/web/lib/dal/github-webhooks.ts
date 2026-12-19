import "server-only";

import { prisma } from "@/lib/prisma";

// A webhook has no browser session. The unique installation identifies the workspace.
// The composite repository foreign key enforces that both records share it.
export async function hasWebhookBinding(input: {
  installationId: string;
  repositoryId: string;
  ownerId: string;
}) {
  const installation = await prisma.gitHubInstallation.findUnique({
    where: {
      installationId: input.installationId,
      accountId: input.ownerId,
      accountType: "USER",
      status: "ACTIVE",
      repositories: { some: { githubId: input.repositoryId } },
    },
    select: { id: true },
  });
  return installation !== null;
}
