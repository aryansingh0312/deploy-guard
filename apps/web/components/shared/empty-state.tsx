import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface EmptyStateProps {
    icon: LucideIcon;
    title: string;
    description: string;
    action?: ReactNode;
}

export function EmptyState({
    icon: Icon,
    title,
    description,
    action,
}: EmptyStateProps) {
    return (
        <div className="flex min-h-[350px] flex-col items-center justify-center rounded-2xl border border-dashed bg-card/50 px-6 py-12 text-center">

            <div className="mb-6 flex size-16 items-center justify-center rounded-2xl border bg-muted">
                <Icon className="size-7 text-muted-foreground" />
            </div>

            <h3 className="font-heading text-xl font-semibold">
                {title}
            </h3>

            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                {description}
            </p>

            {action && (
                <div className="mt-6">
                    {action}
                </div>
            )}
        </div>
    );
}