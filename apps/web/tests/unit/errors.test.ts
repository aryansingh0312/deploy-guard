
import {
    describe,
    it,
    expect,
} from "vitest";

import {
    AppError,
    UnauthorizedError,
    ForbiddenError,
    NotFoundError,
    ValidationError,
    ConflictError,
    isAppError,
} from "@/lib/errors";

describe("Application errors", () => {
    it.each([
        [new UnauthorizedError(), 401, "UNAUTHENTICATED"],
        [new ForbiddenError(), 403, "FORBIDDEN"],
        [new NotFoundError(), 404, "NOT_FOUND"],
        [new ValidationError(), 400, "VALIDATION_ERROR"],
        [new ConflictError(), 409, "CONFLICT"],
    ] as const)(
        "provides structured error information",
        (error, statusCode, code) => {
            expect(error).toBeInstanceOf(Error);
            expect(error).toBeInstanceOf(AppError);

            expect(error.statusCode).toBe(statusCode);
            expect(error.code).toBe(code);

            expect(isAppError(error)).toBe(true);
        }
    );

    it("supports custom error messages", () => {
        const error = new ForbiddenError(
            "Repository access denied"
        );

        expect(error.message).toBe(
            "Repository access denied"
        );

        expect(error.name).toBe("ForbiddenError");
    });

    it("rejects generic errors", () => {
        expect(
            isAppError(new Error("Unexpected error"))
        ).toBe(false);
    });

    it.each([
        null,
        undefined,
        "error",
        403,
        {},
    ])("rejects non-application errors", (value) => {
        expect(isAppError(value)).toBe(false);
    });
});
