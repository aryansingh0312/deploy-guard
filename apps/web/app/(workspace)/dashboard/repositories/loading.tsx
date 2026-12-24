import { Skeleton } from "@/components/ui/skeleton";

export default function RepositoriesLoading() {
    return (
        <div role="status" className="space-y-6">
            <span className="sr-only">Loading repositories</span>
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-2">
                    <Skeleton className="h-8 w-44" />
                    <Skeleton className="h-4 w-64 max-w-full" />
                </div>

                <Skeleton className="h-10 w-40" />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => (
                    <Skeleton
                        key={index}
                        className="h-32 rounded-xl"
                    />
                ))}
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
                {Array.from({ length: 4 }).map((_, index) => (
                    <Skeleton
                        key={index}
                        className="h-72 rounded-xl"
                    />
                ))}
            </div>
        </div>
    );
}
