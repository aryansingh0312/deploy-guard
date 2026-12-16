

import {
    describe,
    it,
    expect,
} from "vitest";

import {
    hasPermission,
    hasAllPermissions,
    hasAnyPermission,
    getRolePermissions,
    type Permission,
} from "@/lib/permissions";

import type {
    WorkspaceRole,
} from "@/types/workspace";


const permissions: Permission[] = [
    "repository:read",
    "repository:connect",
    "repository:remove",
    "assessment:read",
    "assessment:create",
    "member:invite",
    "workspace:update",
    "workspace:delete",
];

const expectedPermissions: Record<
    WorkspaceRole,
    Permission[]
> = {
    OWNER: [
        ...permissions,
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

const roles: WorkspaceRole[] = [
    "OWNER",
    "ADMIN",
    "MEMBER",
];

describe("Workspace role permissions", () => {
    for (const role of roles) {
        describe(role, () => {
            for (const permission of permissions) {
                const allowed =
                    expectedPermissions[role]
                        .includes(permission);

                it(
                    `${allowed ? "allows" : "denies"} ${permission}`,
                    () => {
                        expect(
                            hasPermission(
                                role,
                                permission
                            )
                        ).toBe(allowed);
                    }
                );
            }
        });
    }

describe("Advanced permission checks", () => {
    it("requires all specified permissions", () => {
        expect(
            hasAllPermissions("OWNER", [
                "repository:read",
                "repository:remove",
            ])
        ).toBe(true);

        expect(
            hasAllPermissions("MEMBER", [
                "repository:read",
                "repository:remove",
            ])
        ).toBe(false);
    });

    it("supports checking any permission", () => {
        expect(
            hasAnyPermission("MEMBER", [
                "repository:remove",
                "repository:read",
            ])
        ).toBe(true);
    });

    it("denies access when no permission matches", () => {
        expect(
            hasAnyPermission("MEMBER", [
                "workspace:delete",
                "repository:remove",
            ])
        ).toBe(false);
    });

    it("denies unknown roles", () => {
        const invalidRole =
            "SUPER_ADMIN" as WorkspaceRole;

        expect(
            hasPermission(
                invalidRole,
                "repository:read"
            )
        ).toBe(false);
    });

    it("rejects inherited object properties as roles", () => {
        expect(
            hasPermission(
                "constructor" as WorkspaceRole,
                "repository:read"
            )
        ).toBe(false);
    });

    it("returns a copy of role permissions", () => {
        const permissions =
            getRolePermissions("MEMBER");

        permissions.push("workspace:delete");

        expect(
            hasPermission(
                "MEMBER",
                "workspace:delete"
            )
        ).toBe(false);
    });

    it("returns no permissions for unknown roles", () => {
        expect(
            getRolePermissions(
                "UNKNOWN" as WorkspaceRole
            )
        ).toEqual([]);
    });
});

});
