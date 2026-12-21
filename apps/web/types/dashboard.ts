export interface DashboardStats {
    repositories: number;
    connected: number;
    prImports: number;
    ciImports: number;
    lastPrSync: Date | null;
    lastCiSync: Date | null;
    lastWebhook: Date | null;
    successful: number;
    failed: number;
    withConclusion: number;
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
