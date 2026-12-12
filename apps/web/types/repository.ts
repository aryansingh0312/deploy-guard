export interface RepositorySummary {
    id: string;
    name: string;
    fullName: string;
    description: string | null;
    defaultBranch: string;
    isPrivate: boolean;
    createdAt: Date;
    updatedAt: Date;

    _count: {
        pullRequests: number;
        workflowRuns: number;
    };
}