import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { siGithub } from "simple-icons";
import { Badge } from "@/components/ui/badge";
import { CheckGitHubAccess, ConnectGitHubButton } from "@/components/settings/connect-github-button";
import { startGitHubInstallation } from "@/actions/github";
import { getGitHubIntegrationStatus } from "@/lib/dal/github-installations";
import { formatDateTime } from "@/lib/formatters";
import type { SearchParams } from "@/lib/search-params";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { hasPermission } from "@/lib/permissions";

export const metadata: Metadata = { title: "Integrations" };

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const workspace = await getCurrentWorkspace();
  const canConnect = hasPermission(workspace.role, "repository:connect");
  const integration = await getGitHubIntegrationStatus(workspace.id);
  const failed = (await searchParams).github === "failed";
  const labels = {
    connected: "Connected", disconnected: "Not connected", unavailable: "Unavailable",
    suspended: "Suspended", revoked: "Revoked",
  };
  const availability = {
    connected: integration.status === "connected" ? "Last verified " + formatDateTime(integration.lastVerifiedAt) : "",
    suspended: "Review the installation in GitHub settings.",
    unavailable: "GitHub App installation is unavailable.",
    disconnected: "GitHub will ask you to install and authorize the app.",
    revoked: "Install the app again to reconnect.",
  };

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
          <Badge variant="outline">{labels[integration.status]}</Badge>
        </div>
        <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
          {integration.status === "connected" && <>GitHub App linked to <strong>@{integration.accountLogin}</strong>. Check sync history on each repository.</>}
          {integration.status === "suspended" && <>GitHub access for @{integration.accountLogin} is suspended. Existing history is retained.</>}
          {integration.status === "revoked" && <>GitHub access for @{integration.accountLogin} was revoked. Existing history is retained.</>}
          {(integration.status === "disconnected" || integration.status === "unavailable") &&
            "Connect your personal GitHub account using the same account you signed in with."}
        </p>
        {failed && (
          <p role="alert" className="text-sm text-destructive">
            GitHub verification did not finish. Start again with your personal account in this browser.
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/10 px-5 py-4 sm:px-6">
        <p id="github-availability" className="text-sm text-muted-foreground">
          {availability[integration.status]}
          {!canConnect && integration.status !== "connected" && " Only workspace owners and admins can connect repositories."}
        </p>
        {canConnect && (integration.status === "connected" || integration.status === "suspended") && (
          <CheckGitHubAccess />
        )}
        {integration.status === "connected" && (
          <Link href="/dashboard/repositories" className={buttonVariants({ variant: "outline" })}>
            View repositories
          </Link>
        )}
        {canConnect && integration.status !== "connected" && integration.status !== "suspended" && (
          <form action={startGitHubInstallation}>
            <ConnectGitHubButton disabled={integration.status === "unavailable"} />
          </form>
        )}
      </div>
    </section>
  );
}
