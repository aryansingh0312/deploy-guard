
import { describe, it, expect } from "vitest";

import {
    updateWorkspaceSchema,
} from "@/lib/validations/workspace";

describe("Workspace validation", () => {
    it("accepts a valid workspace name", () => {
        const result = updateWorkspaceSchema.safeParse({
            name: "Engineering Workspace",
        });

        expect(result.success).toBe(true);
    });

    it("trims surrounding whitespace", () => {
        const result = updateWorkspaceSchema.parse({
            name: "  DeployGuard  ",
        });

        expect(result.name).toBe("DeployGuard");
    });

    it.each([
        "",
        " ",
        "AB",
        " A ",
        "a".repeat(61),
    ])("rejects invalid names: %s", (name) => {
        const result = updateWorkspaceSchema.safeParse({
            name,
        });

        expect(result.success).toBe(false);
    });

    it("accepts the minimum allowed length", () => {
        expect(
            updateWorkspaceSchema.safeParse({
                name: "Dev",
            }).success
        ).toBe(true);
    });

    it("accepts the maximum allowed length", () => {
        expect(
            updateWorkspaceSchema.safeParse({
                name: "a".repeat(60),
            }).success
        ).toBe(true);
    });

    it("rejects missing names", () => {
        expect(
            updateWorkspaceSchema.safeParse({}).success
        ).toBe(false);
    });

    it("rejects non-string names", () => {
        expect(
            updateWorkspaceSchema.safeParse({
                name: 123,
            }).success
        ).toBe(false);
    });

    it("ignores unauthorized additional fields", () => {
        const result = updateWorkspaceSchema.parse({
            name: "Engineering",
            personalOwnerId: "another-user",
            role: "OWNER",
        });

        expect(result).toEqual({
            name: "Engineering",
        });
    });
});
