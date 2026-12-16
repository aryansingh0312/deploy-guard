
import { Skeleton } from "@/components/ui/skeleton";

export default function SettingsLoading() {
    return (
        <div className="space-y-8">
            <div className="space-y-3">
                <Skeleton className="h-8 w-32" />
                <Skeleton className="h-4 w-72 max-w-full" />
            </div>

            <div className="max-w-4xl space-y-6">
                <div className="space-y-6 rounded-xl border bg-card p-6">
                    <Skeleton className="h-6 w-44" />
                    <Skeleton className="h-4 w-64 max-w-full" />

                    <div className="space-y-2">
                        <Skeleton className="h-4 w-28" />
                        <Skeleton className="h-10 w-full max-w-md" />
                    </div>

                    <div className="space-y-2">
                        <Skeleton className="h-4 w-28" />
                        <Skeleton className="h-10 w-full max-w-md" />
                    </div>

                    <div className="flex justify-end">
                        <Skeleton className="h-9 w-28" />
                    </div>
                </div>

                <div className="space-y-6 rounded-xl border bg-card p-6">
                    <Skeleton className="h-6 w-48" />

                    {Array.from({ length: 4 }).map((_, i) => (
                        <div
                            key={i}
                            className="flex justify-between gap-4"
                        >
                            <Skeleton className="h-4 w-28" />
                            <Skeleton className="h-4 w-32" />
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
