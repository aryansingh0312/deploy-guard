
import type {
    PullRequestState,
} from "@/types/pull-request";

import type {
    WorkflowStatus,
    WorkflowConclusion,
} from "@/types/workflow-run";

export type SearchParams = Record<
    string,
    string | string[] | undefined
>;

export function getSingleParam(
    value: string | string[] | undefined
): string | undefined {
    return Array.isArray(value) ? value[0] : value;
}

export function parsePage(
    value: string | string[] | undefined
): number {
    const raw = getSingleParam(value);

    if (!raw || !/^\d+$/.test(raw)) {
        return 1;
    }

    const page = Number(raw);

    return Number.isSafeInteger(page) && page > 0
        ? page
        : 1;
}

export function parsePullRequestState(
    value: string | string[] | undefined
): PullRequestState | undefined {
    const state = getSingleParam(value);

    if (
        state === "OPEN" ||
        state === "MERGED" ||
        state === "CLOSED"
    ) {
        return state;
    }

    return undefined;
}


export function parseWorkflowStatus(
    value: string | string[] | undefined
): WorkflowStatus | undefined {
    const status = getSingleParam(value);

    switch (status) {
        case "QUEUED":
        case "IN_PROGRESS":
        case "COMPLETED":
        case "UNKNOWN":
            return status;

        default:
            return undefined;
    }
}

export function parseWorkflowConclusion(
    value: string | string[] | undefined
): WorkflowConclusion | undefined {
    const conclusion = getSingleParam(value);

    switch (conclusion) {
        case "SUCCESS":
        case "FAILURE":
        case "CANCELLED":
        case "SKIPPED":
        case "TIMED_OUT":
        case "ACTION_REQUIRED":
        case "NEUTRAL":
        case "OTHER":
            return conclusion;

        default:
            return undefined;
    }
}

