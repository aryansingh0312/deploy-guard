"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { createInstallationUrl, refreshInstallationAccess } from "@/lib/services/github-installation.service";
import { GitHubApiError } from "@/lib/github/client";
import type { ActionState } from "@/types/action";

export async function checkGitHubAccess(): Promise<ActionState> {
  const workspace = await getCurrentWorkspace();
  try {
    await refreshInstallationAccess(workspace.id);
  } catch (error) {
    const message = error instanceof GitHubApiError && error.retryAfterSeconds
      ? `GitHub rate limit reached. Try again in ${error.retryAfterSeconds} seconds.`
      : "Could not verify access. The last recorded status is shown. Try again later.";
    return { status: "error", message };
  }
  revalidatePath("/dashboard", "layout");
  return { status: "success", message: "GitHub access checked." };
}

// No client-supplied workspace, role, or redirect target.
export async function startGitHubInstallation() {
  const workspace = await getCurrentWorkspace();
  let url: string;
  try {
    url = await createInstallationUrl(workspace.id);
  } catch {
    redirect("/dashboard/settings/integrations?github=failed");
  }
  redirect(url);
}
