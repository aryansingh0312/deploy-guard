
import {
    CircleCheck,
    CircleX,
    CircleMinus,
    Clock,
    LoaderCircle,
    Timer,
    Ban,
    CircleHelp,
    TriangleAlert,
    type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import type {
    WorkflowStatus as WorkflowStatusType,
    WorkflowConclusion,
} from "@/types/workflow-run";

interface StatusConfig {
    label: string;
    icon: LucideIcon;
    className: string;
}

const styles = {
    success:
        "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",

    danger:
        "border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400",

    warning:
        "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400",

    info:
        "border-blue-500/20 bg-blue-500/10 text-blue-700 dark:text-blue-400",

    neutral:
        "border-border bg-muted text-muted-foreground",
};

const statusConfig: Record<WorkflowStatusType, StatusConfig> = {
    QUEUED: {
        label: "Queued",
        icon: Clock,
        className: styles.warning,
    },
    IN_PROGRESS: {
        label: "In progress",
        icon: LoaderCircle,
        className: styles.info,
    },
    COMPLETED: {
        label: "Completed",
        icon: CircleCheck,
        className: styles.neutral,
    },
    UNKNOWN: {
        label: "Unknown",
        icon: CircleHelp,
        className: styles.neutral,
    },
};

const conclusionConfig: Record<
    WorkflowConclusion,
    StatusConfig
> = {
    SUCCESS: {
        label: "Success",
        icon: CircleCheck,
        className: styles.success,
    },
    FAILURE: {
        label: "Failure",
        icon: CircleX,
        className: styles.danger,
    },
    CANCELLED: {
        label: "Cancelled",
        icon: Ban,
        className: styles.neutral,
    },
    SKIPPED: {
        label: "Skipped",
        icon: CircleMinus,
        className: styles.neutral,
    },
    TIMED_OUT: {
        label: "Timed out",
        icon: Timer,
        className: styles.danger,
    },
    ACTION_REQUIRED: {
        label: "Action required",
        icon: TriangleAlert,
        className: styles.warning,
    },
    NEUTRAL: {
        label: "Neutral",
        icon: CircleMinus,
        className: styles.neutral,
    },
    OTHER: {
        label: "Other",
        icon: CircleHelp,
        className: styles.neutral,
    },
};

interface WorkflowStatusProps {
    status: WorkflowStatusType;
    conclusion: WorkflowConclusion | null;
}

export function WorkflowStatus({
    status,
    conclusion,
}: WorkflowStatusProps) {
    const config =
        status === "COMPLETED" && conclusion
            ? conclusionConfig[conclusion]
            : statusConfig[status];

    const Icon = config.icon;

    return (
        <Badge
            variant="outline"
            className={cn(
                "gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 font-medium",
                config.className
            )}
        >
            <Icon
                className={cn(
                    "size-3",
                    status === "IN_PROGRESS" &&
                        "motion-safe:animate-spin"
                )}
            />

            {config.label}
        </Badge>
    );
}
