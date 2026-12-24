import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { OfflineBenchmark, PredictionHistory, WorkspaceMetrics } from "@/components/dashboard/model-analytics";
import { Pagination } from "@/components/shared/pagination";
import { getModelAnalytics } from "@/lib/dal/model-analytics";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import type { SearchParams } from "@/lib/search-params";
import Loading from "./loading";

export const metadata: Metadata = {
  title: "Model analytics",
};

type Props = { searchParams: Promise<SearchParams> };

async function Content({ searchParams }: Props) {
  const workspace = await getCurrentWorkspace();
  const data = await getModelAnalytics(workspace.id, await searchParams);
  return <div className="space-y-5">
    <PageHeader title="Model analytics" description="Track prediction checks and CI outcomes across your workspace." />
    <WorkspaceMetrics data={data} />
    <PredictionHistory items={data.items} />
    <Pagination page={data.page} pageSize={data.pageSize} total={data.counts.total} totalPages={data.totalPages} />
    <OfflineBenchmark />
  </div>;
}

export default function Page(props: Props) {
  return <Suspense fallback={<Loading />}><Content {...props} /></Suspense>;
}
