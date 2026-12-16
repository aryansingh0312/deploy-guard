import { Skeleton } from "@/components/ui/skeleton";

export default function IntegrationsLoading() {
  return (
    <div role="status" aria-label="Loading integrations" className="space-y-4 rounded-xl border bg-card p-6">
      <div className="flex justify-between gap-3">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-5 w-24" />
      </div>
      <Skeleton className="h-12 w-full max-w-prose" />
      <Skeleton className="ml-auto h-8 w-32" />
    </div>
  );
}
