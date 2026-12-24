import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { ClipboardList } from "lucide-react";
import { AssessmentCard } from "@/components/dashboard/assessment-card";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { Button, buttonVariants } from "@/components/ui/button";
import { getAssessments } from "@/lib/dal/assessments";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import type { SearchParams } from "@/lib/search-params";
import Loading from "./loading";

export const metadata: Metadata = {
  title: "Risk assessments",
};

type Props = { searchParams: Promise<SearchParams> };
const route = "/dashboard/assessments";
const select = "h-9 w-full rounded-lg border bg-background px-3 text-sm focus-visible:ring-2 focus-visible:ring-ring";

async function Content({ searchParams }: Props) {
  const workspace = await getCurrentWorkspace();
  const result = await getAssessments(workspace.id, await searchParams);
  const { items, repositories, repositoryId, severity, page, pageSize, total, totalPages } = result;
  const { coverage } = result;
  const filtered = Boolean(repositoryId || severity || coverage || result.snapshotId);
  return (
    <div className="space-y-6">
      <PageHeader title="Risk assessments"
        description="Severity comes from review rules applied at the request cutoff. Unknown means the evidence was incomplete. ML prediction status is shown separately." />
      {result.snapshotId && <p className="text-sm">Showing one selected assessment. Apply filters to search all assessments.</p>}
      <Form action={route} key={JSON.stringify([repositoryId, severity, coverage])}
        className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="min-w-0 flex-1 space-y-2 text-sm font-medium">
          <span className="block">Repository</span>
          <select name="repository" defaultValue={repositoryId ?? ""} className={select}>
            <option value="">All repositories</option>
            {repositoryId && !repositories.some(repo => repo.id === repositoryId) &&
              <option value={repositoryId}>Unavailable repository</option>}
            {repositories.map(repo => <option key={repo.id} value={repo.id}>{repo.fullName}</option>)}
          </select>
        </label>
        <label className="space-y-2 text-sm font-medium sm:w-40">
          <span className="block">Severity</span>
          <select name="severity" defaultValue={severity ?? ""} className={select}>
            <option value="">All severities</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
            <option value="unknown">Unknown</option>
          </select>
        </label>
        <label className="space-y-2 text-sm font-medium sm:w-44">
          <span className="block">Evidence coverage</span>
          <select name="coverage" defaultValue={coverage ?? ""} className={select}>
            <option value="">All coverage levels</option>
            <option value="complete">Complete</option>
            <option value="partial">Partial</option>
            <option value="unavailable">Unavailable</option>
          </select>
        </label>
        <Button type="submit">Apply filters</Button>
        {filtered && <Link href={route} className={buttonVariants({ variant: "outline" })}>Clear</Link>}
      </Form>
      {items.length ? (
        <div className="space-y-4">
          {items.map(item => <AssessmentCard key={item.id} item={item} />)}
        </div>
      ) : (
        <EmptyState icon={ClipboardList} title={filtered ? "No matching assessments" : "No assessments yet"}
          description={filtered ? "Clear the filters to view all recorded assessments." :
            "Assessments appear after an eligible first workflow request on a connected repository."}
          action={<Link className={buttonVariants({ variant: "outline" })}
            href={filtered ? route : "/dashboard/repositories"}>{filtered ? "Clear filters" : "View repositories"}</Link>} />
      )}
      <Pagination page={page} pageSize={pageSize} total={total} totalPages={totalPages} />
    </div>
  );
}

export default function Page(props: Props) {
  return <Suspense fallback={<Loading />}><Content {...props} /></Suspense>;
}
