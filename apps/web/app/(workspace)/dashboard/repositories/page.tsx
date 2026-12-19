
import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus } from "lucide-react";

import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { hasPermission } from "@/lib/permissions";
import { PageHeader } from "@/components/dashboard/page-header";
import { RepositoryStats } from "@/components/repositories/repository-stats";
import { RepositoryList } from "@/components/repositories/repository-list";

import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { getRepositories } from "@/lib/dal/repositories";

import RepositoriesLoading from "./loading";

export const metadata: Metadata = {
    title: "Repositories",
};

async function RepositoriesContent() {
    const workspace = await getCurrentWorkspace();

    const repositories = await getRepositories(workspace.id);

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

            <RepositoryStats repositories={repositories} />

            <RepositoryList repositories={repositories} canSync={hasPermission(workspace.role, "repository:connect")} />
        </div>
    );
}

export default function RepositoriesPage() {
    return (
        <Suspense fallback={<RepositoriesLoading />}>
            <RepositoriesContent />
        </Suspense>
    );
}
