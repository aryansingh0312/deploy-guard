"use server";

import { redirect } from "next/navigation";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { createInstallationUrl } from "@/lib/services/github-installation.service";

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
