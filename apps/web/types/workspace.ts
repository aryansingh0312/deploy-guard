export type WorkspaceRole = "OWNER" | "ADMIN" | "MEMBER";

export interface WorkspaceSummary {
    id: string;
    name: string;
    slug: string;
    role: WorkspaceRole;
}