
export type ErrorCode =
    | "UNAUTHENTICATED"
    | "FORBIDDEN"
    | "NOT_FOUND"
    | "VALIDATION_ERROR"
    | "CONFLICT"
    | "INTERNAL_ERROR";

export class AppError extends Error {
    constructor(
        message: string,
        public readonly code: ErrorCode,
        public readonly statusCode: number
    ) {
        super(message);

        this.name = new.target.name;
    }
}

export class UnauthorizedError extends AppError {
    constructor(
        message = "Authentication required"
    ) {
        super(message, "UNAUTHENTICATED", 401);
    }
}

export class ForbiddenError extends AppError {
    constructor(
        message = "Forbidden: insufficient permissions"
    ) {
        super(message, "FORBIDDEN", 403);
    }
}

export class NotFoundError extends AppError {
    constructor(
        message = "Resource not found"
    ) {
        super(message, "NOT_FOUND", 404);
    }
}

export class ValidationError extends AppError {
    constructor(
        message = "Invalid input"
    ) {
        super(message, "VALIDATION_ERROR", 400);
    }
}

export class ConflictError extends AppError {
    constructor(
        message = "Resource already exists"
    ) {
        super(message, "CONFLICT", 409);
    }
}

export function isAppError(
    error: unknown
): error is AppError {
    return error instanceof AppError;
}
