
export type PullRequestState =
    | "OPEN"
    | "CLOSED"
    | "MERGED";

export interface PullRequestSummary {
    id: string;
    number: number;
    title: string;
    state: PullRequestState;
    authorLogin: string | null;

    headBranch: string;
    baseBranch: string;
    headSha: string;

    additions: number;
    deletions: number;
    changedFiles: number;

    openedAt: Date;
    updatedAt: Date;

    repository: {
        id: string;
        name: string;
        fullName: string;
    };
}

export interface PullRequestStats {
    total: number;
    open: number;
    merged: number;
    closed: number;
}

export interface PullRequestFilters {
    search?: string;
    state?: PullRequestState;
    repositoryId?: string;
    page?: number;
    pageSize?: number;
}

export interface PaginatedPullRequests {
    items: PullRequestSummary[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
}
