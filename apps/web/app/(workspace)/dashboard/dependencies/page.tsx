import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Package } from "lucide-react";
import { DependencyPaths } from "@/components/dashboard/dependency-paths";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { getDependencyHistory } from "@/lib/dal/dependencies";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { formatDateTime } from "@/lib/formatters";
import { hasPermission } from "@/lib/permissions";
import type { SearchParams } from "@/lib/search-params";
import Loading from "./loading";

export const metadata: Metadata = {
  title: "Dependencies",
};

type Props = { searchParams: Promise<SearchParams> };
const route = "/dashboard/dependencies";
const link = "text-primary underline-offset-4 hover:underline focus-visible:outline-ring";

async function Content({ searchParams }: Props) {
  const workspace = await getCurrentWorkspace();
  const { items, changed, ...pagination } = await getDependencyHistory(workspace.id, await searchParams);
  const canCheck = hasPermission(workspace.role, "repository:connect");
  return <div className="space-y-5">
    <PageHeader title="Dependency changes"
      description="One entry per pre-run assessment. File changes can affect installed versions. These signals do not establish whether a package is vulnerable." />
    <nav aria-label="Dependency history" className="flex flex-wrap gap-4 text-sm">
      <Link href={route} aria-current={!changed ? "page" : undefined}
        className={changed ? link : "font-semibold underline underline-offset-4"}>All assessments</Link>
      <Link href={route + "?view=changed"} aria-current={changed ? "page" : undefined}
        className={!changed ? link : "font-semibold underline underline-offset-4"}>Changes detected</Link>
    </nav>
    {!items.length && <EmptyState icon={Package} title={changed ? "No recorded dependency changes" : "No assessments yet"}
      description={changed ? "Incomplete evidence can hide changes. Check all assessments for coverage." :
        "Dependency signals appear with eligible workflow assessments."}
      action={<Link className={link} href={changed ? route : "/dashboard/repositories"}>
        {changed ? "All assessments" : "View repositories"}</Link>} />}
    {items.map(item => {
      const { repository, pullNumber } = item;
      const complete = item.coverage === "complete";
      const coverage = complete ? "Complete" : item.coverage === "partial" ? "Partial" : "Unavailable";
      const signal = item.dependencies === true ? "Dependency file changed" :
        complete && item.dependencies === false ? "No recognized changes" : "Unknown";
      return <Card key={item.id}>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="break-all font-heading font-semibold">
              <Link className={link} href={{ pathname: "/dashboard/repositories",
                query: { repository: repository.id } }}>{repository.fullName}</Link>
            </h2>
            <Badge variant="outline">{signal}</Badge>
            <span className="text-sm text-muted-foreground">{coverage} evidence</span>
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            {pullNumber && <Link className={link} href={{ pathname: "/dashboard/pull-requests",
              query: { repository: repository.id, q: "#" + pullNumber } }}>PR #{pullNumber}</Link>}
            <Link className={link} href={{ pathname: "/dashboard/assessments", query: { snapshot: item.id } }}>
              Assessment for run #{item.githubRunId}
            </Link>
            <time className="text-muted-foreground" dateTime={item.cutoff.toISOString()}>{formatDateTime(item.cutoff)}</time>
          </div>
          {item.dependencies && <p className="text-sm">Review version changes and verify a clean install in CI.</p>}
          {pullNumber && item.pullBaseSha && item.pullHeadSha ?
            canCheck ? <DependencyPaths snapshotId={item.id} /> :
              <p className="text-sm text-muted-foreground">An owner or admin can check paths on GitHub.</p> :
            <p className="text-sm text-muted-foreground">No PR revision available for a path check.</p>}
        </CardContent>
      </Card>;
    })}
    <Pagination {...pagination} />
  </div>;
}

export default function Page(props: Props) {
  return <Suspense fallback={<Loading />}><Content {...props} /></Suspense>;
}
