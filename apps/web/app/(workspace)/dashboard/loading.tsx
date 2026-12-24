
import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
    return (
        <div role="status" className="space-y-6">
            <span className="sr-only">Loading dashboard overview</span>
            {/* Page header */}
            <div className="space-y-2">
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-4 w-80 max-w-full" />
            </div>

            {/* Overview statistics */}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {Array.from({ length: 4 }).map((_, index) => (
                    <div
                        key={index}
                        className="space-y-4 rounded-xl border bg-card p-5"
                    >
                        <div className="flex items-center justify-between">
                            <Skeleton className="h-4 w-28" />
                            <Skeleton className="size-8 rounded-lg" />
                        </div>

                        <Skeleton className="h-8 w-20" />
                        <Skeleton className="h-3 w-32" />
                    </div>
                ))}
            </div>

            {/* History coverage */}
            <Skeleton className="h-36 w-full rounded-xl" />
            {/* CI activity chart */}
            <div className="space-y-4 rounded-xl border bg-card p-6">
                <Skeleton className="h-6 w-32" />
                <Skeleton className="h-4 w-64 max-w-full" />
                <Skeleton className="h-[300px] w-full rounded-lg" />
            </div>

            {/* Recent GitHub activity */}
            <div className="grid gap-4 xl:grid-cols-2">
                <Skeleton className="h-64 w-full rounded-xl" />
                <Skeleton className="h-64 w-full rounded-xl" />
            </div>
        </div>
    );
}
