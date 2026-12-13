
import {
    GitPullRequest,
    GitMerge,
    GitPullRequestClosed,
    type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

import type { PullRequestState } from "@/types/pull-request";

interface StatusConfig {
    label: string;
    icon: LucideIcon;
    className: string;
}

const statusConfig: Record<PullRequestState, StatusConfig> = {
    OPEN: {
        label: "Open",
        icon: GitPullRequest,
        className:
            "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
    },

    MERGED: {
        label: "Merged",
        icon: GitMerge,
        className:
            "border-violet-500/20 bg-violet-500/10 text-violet-700 dark:text-violet-400",
    },

    CLOSED: {
        label: "Closed",
        icon: GitPullRequestClosed,
        className:
            "border-rose-500/20 bg-rose-500/10 text-rose-700 dark:text-rose-400",
    },
};

interface PullRequestStatusProps {
    state: PullRequestState;
}

export function PullRequestStatus({
    state,
}: PullRequestStatusProps) {
    const config = statusConfig[state];
    const Icon = config.icon;

    return (
        <Badge
            variant="outline"
            className={cn(
                "gap-1.5 rounded-full px-2.5 py-1 font-medium",
                config.className
            )}
        >
            <Icon className="size-3" />
            {config.label}
        </Badge>
    );
}
