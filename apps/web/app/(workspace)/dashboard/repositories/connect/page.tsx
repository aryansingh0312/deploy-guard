import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/dashboard/page-header";
import { RepositoryPicker } from "@/components/repositories/repository-picker";
import { Pagination } from "@/components/shared/pagination";
import { buttonVariants } from "@/components/ui/button";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { GitHubApiError, repositoryPageSize } from "@/lib/github/client";
import { hasPermission } from "@/lib/permissions";
import { parsePage, type SearchParams } from "@/lib/search-params";
import { discoverRepositories } from "@/lib/services/repository-connection.service";

export const metadata: Metadata = { title: "Connect repositories" };

function Notice({ message, href, label }: { message: string; href: string; label: string }) {
  return (
    <div className="space-y-4 rounded-xl border bg-card p-6">
      <p role="status" className="text-sm">{message}</p>
      <Link href={href} prefetch={false} className={buttonVariants({ variant: "outline" })}>
        {label}
      </Link>
    </div>
  );
}

async function Selection({ page }: { page: number }) {
  const workspace = await getCurrentWorkspace();
  if (!hasPermission(workspace.role, "repository:connect")) {
    return <Notice message="Only owners and admins can connect repositories."
      href="/dashboard/repositories" label="Back to repositories" />;
  }

  let result;
  try {
    result = await discoverRepositories(workspace.id, page);
  } catch (error) {
    const message = error instanceof GitHubApiError && error.retryAfterSeconds
      ? "GitHub rate limit reached. Retry in " + error.retryAfterSeconds + " seconds."
      : "Could not load repositories. Check the GitHub App installation and try again.";
    return <Notice message={message} href="/dashboard/settings/integrations" label="Check integration" />;
  }

  if (!result || result.total === 0) {
    return <Notice message={!result ? "Connect your personal GitHub account first."
      : "GitHub has granted access to no repositories. Review the app’s repository access on GitHub."}
      href={!result ? "/dashboard/settings/integrations" : "https://github.com/settings/installations"}
      label={!result ? "Open integrations" : "Manage GitHub Apps"} />;
  }
  if (result.options.length === 0) {
    return <Notice message="This page is empty. GitHub access may have changed."
      href="/dashboard/repositories/connect" label="Return to first page" />;
  }

  const totalPages = Math.ceil(result.total / repositoryPageSize);
  return (
    <>
      <RepositoryPicker key={result.bindingId + "-" + page} bindingId={result.bindingId}
        page={page} options={result.options} />
      {totalPages > 1 && <Pagination page={page} pageSize={repositoryPageSize}
        total={result.total} totalPages={totalPages} />}
    </>
  );
}

export default async function ConnectPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const page = parsePage((await searchParams).page);
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title="Connect repositories"
        description="Choose repositories from your GitHub App installation. This saves repository details only. Pull requests and workflow runs will sync separately." />
      <Selection page={page} />
    </div>
  );
}
