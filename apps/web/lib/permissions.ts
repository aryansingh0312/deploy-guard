
import type {
    WorkspaceRole,
} from "@/types/workspace";

export type Permission =
    | "repository:read"
    | "repository:connect"
    | "repository:remove"
    | "assessment:read"
    | "assessment:create"
    | "member:invite"
    | "workspace:update"
    | "workspace:delete";

const rolePermissions: Record<
    WorkspaceRole,
    readonly Permission[]
> = {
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
    if (
        !Object.prototype.hasOwnProperty.call(
            rolePermissions,
            role
        )
    ) {
        return false;
    }

    return rolePermissions[role].includes(
        permission
    );
}

export function hasAllPermissions(
    role: WorkspaceRole,
    permissions: readonly Permission[]
): boolean {
    return permissions.every(
        (permission) =>
            hasPermission(role, permission)
    );
}

export function hasAnyPermission(
    role: WorkspaceRole,
    permissions: readonly Permission[]
): boolean {
    return permissions.some(
        (permission) =>
            hasPermission(role, permission)
    );
}

export function getRolePermissions(
    role: WorkspaceRole
): Permission[] {
    if (
        !Object.prototype.hasOwnProperty.call(
            rolePermissions,
            role
        )
    ) {
        return [];
    }

    return [...rolePermissions[role]];
}
