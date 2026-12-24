import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return <div role="status" className="space-y-4 motion-reduce:*:animate-none">
    <span className="sr-only">Loading dependency changes</span>
    <Skeleton className="h-10 w-56" />
    <Skeleton className="h-40 w-full" />
    <Skeleton className="h-40 w-full" />
  </div>;
}
