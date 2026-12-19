export interface DashboardStats {
    repositories: number;
    prIncomplete: boolean;
    ciIncomplete: boolean;
    openPullRequests: number | null;
    workflowRuns: number | null;
    ciSuccessRate: number | null;
}

export interface CIActivityPoint {
    date: string;
    passed: number;
    failed: number;
    other: number;
}
