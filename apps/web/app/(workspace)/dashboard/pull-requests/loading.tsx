
import { Skeleton } from "@/components/ui/skeleton";

export default function PullRequestsLoading() {
    return (
        <div role="status" className="space-y-6">
            <span className="sr-only">Loading pull requests</span>
            <div className="space-y-2">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-4 w-80 max-w-full" />
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }).map((_, index) => (
                    <div
                        key={index}
                        className="space-y-4 rounded-xl border bg-card p-5"
                    >
                        <div className="flex items-center justify-between">
                            <Skeleton className="h-4 w-24" />
                            <Skeleton className="size-8 rounded-lg" />
                        </div>

                        <Skeleton className="h-8 w-16" />
                        <Skeleton className="h-3 w-32" />
                    </div>
                ))}
            </div>

            <div className="overflow-hidden rounded-xl border bg-card">
                <div className="space-y-2 border-b p-5">
                    <Skeleton className="h-6 w-40" />
                    <Skeleton className="h-4 w-64 max-w-full" />
                </div>

                {Array.from({ length: 6 }).map((_, index) => (
                    <div
                        key={index}
                        className="flex items-center gap-4 border-b p-5 last:border-b-0"
                    >
                        <Skeleton className="size-9 shrink-0 rounded-lg" />

                        <div className="flex-1 space-y-2">
                            <Skeleton className="h-4 w-3/4" />
                            <Skeleton className="h-3 w-1/3" />
                        </div>

                        <Skeleton className="h-6 w-16 rounded-full" />

                        <Skeleton className="hidden h-4 w-24 md:block" />
                    </div>
                ))}
            </div>
        </div>
    );
}
