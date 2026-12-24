
export type WorkflowStatus =
    | "QUEUED"
    | "IN_PROGRESS"
    | "COMPLETED"
    | "UNKNOWN";

export type WorkflowConclusion =
    | "SUCCESS"
    | "FAILURE"
    | "CANCELLED"
    | "SKIPPED"
    | "TIMED_OUT"
    | "ACTION_REQUIRED"
    | "NEUTRAL"
    | "OTHER";

export interface WorkflowRunSummary {
    id: string;
    githubRunId: string;
    attempt: number;

    workflowName: string;

    status: WorkflowStatus;
    conclusion: WorkflowConclusion | null;

    headSha: string;
    branch: string | null;

    startedAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;

    repository: {
        id: string;
        name: string;
        fullName: string;
    };
}

export interface WorkflowRunStats {
    total: number;
    successful: number;
    failed: number;
    inProgress: number;
    queued: number;
    completed: number;
    withConclusion: number;
    successRate: number | null;
    averageDurationMs: number | null;
}

export interface WorkflowRunFilters {
    githubRunId?: string;
    attempt?: string;
    search?: string;
    status?: WorkflowStatus;
    conclusion?: WorkflowConclusion;
    repositoryId?: string;
    page?: number;
    pageSize?: number;
}

export interface PaginatedWorkflowRuns {
    items: WorkflowRunSummary[];
    total: number;
    page: number;
    pageSize: number;
    totalPages: number;
}
