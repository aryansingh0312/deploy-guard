import type { Metadata } from "next";
import { siGithub } from "simple-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { hasPermission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Integrations" };

export default async function IntegrationsPage() {
  const workspace = await getCurrentWorkspace();
  const canConnect = hasPermission(workspace.role, "repository:connect");

  return (
    <section aria-labelledby="github-title" className="overflow-hidden rounded-xl border bg-card">
      <div className="space-y-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-6 fill-current">
              <path d={siGithub.path} />
            </svg>
            <h2 id="github-title" className="font-heading text-lg font-semibold">
              GitHub
            </h2>
          </div>
          <Badge variant="outline">Not connected</Badge>
        </div>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          Signing in with GitHub verifies your identity. This workspace needs a
          separate GitHub App installation to sync repositories, pull requests
          and GitHub Actions runs.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/10 px-5 py-4 sm:px-6">
        <p id="github-availability" className="text-sm text-muted-foreground">
          GitHub App installation is unavailable.
          {!canConnect && " Only workspace owners and admins can connect repositories."}
        </p>
        {canConnect && (
          <Button type="button" disabled aria-describedby="github-availability">
            Connect GitHub
          </Button>
        )}
      </div>
    </section>
  );
}
