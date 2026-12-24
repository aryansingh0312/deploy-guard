
import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus } from "lucide-react";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { hasPermission } from "@/lib/permissions";
import { PageHeader } from "@/components/dashboard/page-header";
import { RepositoryStats } from "@/components/repositories/repository-stats";
import { RepositoryList } from "@/components/repositories/repository-list";
import { WebhookFailures } from "@/components/repositories/webhook-failures";
import { getWebhookFailures } from "@/lib/services/webhook-recovery";

import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { getRepositories } from "@/lib/dal/repositories";
import { getSingleParam, type SearchParams } from "@/lib/search-params";

import RepositoriesLoading from "./loading";

export const metadata: Metadata = {
    title: "Repositories",
};

type Props = { searchParams: Promise<SearchParams> };

async function RepositoriesContent({ searchParams }: Props) {
    const repositoryId = getSingleParam((await searchParams).repository) || undefined;
    const workspace = await getCurrentWorkspace();

    const [repositories, failures] = await Promise.all([
        getRepositories(workspace.id, repositoryId),
        repositoryId ? [] : getWebhookFailures(workspace.id),
    ]);

    return (
        <div className="space-y-6">
            <PageHeader
                title="Repositories"
                description="Manage and monitor your connected GitHub repositories."
                actions={hasPermission(workspace.role, "repository:connect") && (
                    <Link href="/dashboard/repositories/connect" prefetch={false} className={buttonVariants()}>
                        <Plus className="size-4" />
                        Connect repository
                    </Link>
                )}
            />

            {repositoryId ? (
                <Link href="/dashboard/repositories" className={buttonVariants({ variant: "outline" })}>
                    View all repositories
                </Link>
            ) : (
                <>
                    <RepositoryStats repositories={repositories} />
                    <WebhookFailures failures={failures} />
                </>
            )}
            {repositoryId && repositories.length === 0 ? (
                <p role="status">Repository unavailable in this workspace.</p>
            ) : (
                <RepositoryList repositories={repositories} canSync={hasPermission(workspace.role, "repository:connect")} />
            )}
        </div>
    );
}

export default function RepositoriesPage({ searchParams }: Props) {
    return (
        <Suspense fallback={<RepositoriesLoading />}>
            <RepositoriesContent searchParams={searchParams} />
        </Suspense>
    );
}
