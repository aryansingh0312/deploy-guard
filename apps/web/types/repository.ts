import type { SyncStatus } from "@/generated/prisma/enums";

export interface SyncSummary {
    status: SyncStatus;
    createdAt: Date;
    startedAt: Date | null;
    finishedAt: Date | null;
    retryAt: Date | null;
    retries: number;
    pullsRead: number | null;
    runsRead: number | null;
}

export interface RepositoryOption {
    githubId: string;
    fullName: string;
    defaultBranch: string;
    isPrivate: boolean;
    availability: "available" | "connected" | "other-installation";
}

export interface RepositorySummary {
    id: string;
    name: string;
    fullName: string;
    description: string | null;
    defaultBranch: string;
    isPrivate: boolean;
    createdAt: Date;
    updatedAt: Date;
    githubInstallation: {
        status: "ACTIVE" | "SUSPENDED" | "REVOKED";
    } | null;
    pullRequestsSyncedAt: Date | null;
    workflowRunsSyncedAt: Date | null;
    lastSyncFailedAt: Date | null;
    latestSync: SyncSummary | null;

    _count: {
        pullRequests: number;
        workflowRuns: number;
    };
}
