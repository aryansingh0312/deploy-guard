import "server-only";

import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import {
  beginGitHubAuthorization,
  finishGitHubAuthorization,
} from "@/lib/services/github-installation.service";

const settings = "/dashboard/settings/integrations";

function redirectTo(location: string) {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

export async function handleGitHubCallback(request: Request, phase: "install" | "authorize") {
  const query = new URL(request.url).searchParams;
  const failure = redirectTo(settings + "?github=failed");
  if (query.has("error") || query.getAll("state").length !== 1) return failure;

  try {
    const workspace = await getCurrentWorkspace();
    const state = query.get("state");
    if (phase === "install") {
      const action = query.get("setup_action");
      if (query.getAll("installation_id").length !== 1 || query.has("code") ||
          query.getAll("setup_action").length > 1 ||
          (action !== null && action !== "install" && action !== "update")) return failure;
      return redirectTo(await beginGitHubAuthorization(workspace.id, state, query.get("installation_id")));
    }

    if (query.getAll("code").length !== 1 || query.has("installation_id")) return failure;
    await finishGitHubAuthorization(workspace.id, state, query.get("code"));
    return redirectTo(settings);
  } catch {
    // Never forward callback parameters, token responses or provider errors.
    return failure;
  }
}
