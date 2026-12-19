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

    _count: {
        pullRequests: number;
        workflowRuns: number;
    };
}
