export interface DashboardStats {
    repositories: number;
    openPullRequests: number;
    workflowRuns: number;
    ciSuccessRate: number | null;
}

export interface CIActivityPoint {
    date: string;
    passed: number;
    failed: number;
    other: number;
}