
import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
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

    const repositories = await getRepositories(
        workspace.id
    );

    return (
        <div className="space-y-6">
            <PageHeader
                title="Repositories"
                description="Manage and monitor your connected GitHub repositories."
                actions={
                    <Button disabled>
                        <Plus className="size-4" />
                        Connect repository
                    </Button>
                }
            />

            <RepositoryStats repositories={repositories} />

            <RepositoryList repositories={repositories} />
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
