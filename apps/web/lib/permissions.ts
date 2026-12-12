
import type { WorkspaceRole } from "@/types/workspace";

export type Permission =
    | "repository:read"
    | "repository:connect"
    | "repository:remove"
    | "assessment:read"
    | "assessment:create"
    | "member:invite"
    | "workspace:update"
    | "workspace:delete";

const rolePermissions: Record<WorkspaceRole, Permission[]> = {
    OWNER: [
        "repository:read",
        "repository:connect",
        "repository:remove",
        "assessment:read",
        "assessment:create",
        "member:invite",
        "workspace:update",
        "workspace:delete",
    ],

    ADMIN: [
        "repository:read",
        "repository:connect",
        "repository:remove",
        "assessment:read",
        "assessment:create",
        "member:invite",
        "workspace:update",
    ],

    MEMBER: [
        "repository:read",
        "assessment:read",
        "assessment:create",
    ],
};

export function hasPermission(
    role: WorkspaceRole,
    permission: Permission
): boolean {
    return rolePermissions[role].includes(permission);
}
