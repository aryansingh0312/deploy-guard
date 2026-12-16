
import { describe, it, expect } from "vitest";

import {
    updateAccountSchema,
} from "@/lib/validations/account";

describe("Account validation", () => {
    it("accepts a valid display name", () => {
        const result = updateAccountSchema.parse({
            name: "Aryan Singh",
        });

        expect(result.name).toBe("Aryan Singh");
    });

    it("trims surrounding whitespace", () => {
        const result = updateAccountSchema.parse({
            name: "  Aryan Singh  ",
        });

        expect(result.name).toBe("Aryan Singh");
    });

    it.each([
        "",
        " ",
        "A",
        "a".repeat(81),
    ])("rejects invalid name: %s", (name) => {
        expect(
            updateAccountSchema.safeParse({
                name,
            }).success
        ).toBe(false);
    });

    it("accepts the minimum allowed length", () => {
        expect(
            updateAccountSchema.safeParse({
                name: "AB",
            }).success
        ).toBe(true);
    });

    it("accepts the maximum allowed length", () => {
        expect(
            updateAccountSchema.safeParse({
                name: "a".repeat(80),
            }).success
        ).toBe(true);
    });

    it.each([
        "आर्यन सिंह",
        "José García",
        "O'Connor",
        "Anne-Marie",
        "山田太郎",
    ])("accepts international name: %s", (name) => {
        expect(
            updateAccountSchema.safeParse({
                name,
            }).success
        ).toBe(true);
    });

    it.each([
        "Aryan\nSingh",
        "Aryan\tSingh",
        "Aryan\u0000Singh",
        "\nAryan",
        "Aryan\t",
    ])("rejects control characters", (name) => {
        expect(
            updateAccountSchema.safeParse({
                name,
            }).success
        ).toBe(false);
    });

    it("rejects missing names", () => {
        expect(
            updateAccountSchema.safeParse({}).success
        ).toBe(false);
    });

    it("rejects non-string names", () => {
        expect(
            updateAccountSchema.safeParse({
                name: 123,
            }).success
        ).toBe(false);
    });

    it("rejects null names", () => {
        expect(
            updateAccountSchema.safeParse({
                name: null,
            }).success
        ).toBe(false);
    });

    it("strips unauthorized fields", () => {
        const result = updateAccountSchema.parse({
            name: "Updated Name",
            id: "another-user",
            email: "attacker@example.com",
            role: "OWNER",
        });

        expect(result).toEqual({
            name: "Updated Name",
        });
    });
});