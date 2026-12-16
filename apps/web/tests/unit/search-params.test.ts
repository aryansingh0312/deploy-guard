
import {
    describe,
    it,
    expect,
} from "vitest";

import {
    getSingleParam,
    parsePage,
    parsePullRequestState,
    parseWorkflowStatus,
    parseWorkflowConclusion,
} from "@/lib/search-params";

describe("getSingleParam", () => {
    it("returns a single string", () => {
        expect(
            getSingleParam("hello")
        ).toBe("hello");
    });

    it("returns the first array value", () => {
        expect(
            getSingleParam(["first", "second"])
        ).toBe("first");
    });

    it("handles undefined values", () => {
        expect(
            getSingleParam(undefined)
        ).toBeUndefined();
    });

    it("handles empty arrays", () => {
        expect(
            getSingleParam([])
        ).toBeUndefined();
    });
});

describe("parsePage", () => {
    it.each([
        ["1", 1],
        ["2", 2],
        ["100", 100],
        ["001", 1],
        ["0", 1],
        ["-1", 1],
        ["hello", 1],
        ["1.5", 1],
        ["1e5", 1],
        ["", 1],
        ["Infinity", 1],
        ["9007199254740992", 1],
    ])(
        "parses %s as page %s",
        (input, expected) => {
            expect(
                parsePage(input)
            ).toBe(expected);
        }
    );

    it("defaults to page one", () => {
        expect(
            parsePage(undefined)
        ).toBe(1);
    });

    it("uses the first repeated parameter", () => {
        expect(
            parsePage(["3", "5"])
        ).toBe(3);
    });
});

describe("parsePullRequestState", () => {
    it.each([
        "OPEN",
        "MERGED",
        "CLOSED",
    ])("accepts %s", (state) => {
        expect(
            parsePullRequestState(state)
        ).toBe(state);
    });

    it.each([
        "INVALID",
        "open",
        "",
        "ALL",
        undefined,
    ])("rejects %s", (state) => {
        expect(
            parsePullRequestState(state)
        ).toBeUndefined();
    });
});

describe("parseWorkflowStatus", () => {
    it.each([
        "QUEUED",
        "IN_PROGRESS",
        "COMPLETED",
        "UNKNOWN",
    ])("accepts %s", (status) => {
        expect(
            parseWorkflowStatus(status)
        ).toBe(status);
    });

    it.each([
        "SUCCESS",
        "INVALID",
        "",
        undefined,
    ])("rejects %s", (status) => {
        expect(
            parseWorkflowStatus(status)
        ).toBeUndefined();
    });
});

describe("parseWorkflowConclusion", () => {
    it.each([
        "SUCCESS",
        "FAILURE",
        "CANCELLED",
        "SKIPPED",
        "TIMED_OUT",
        "ACTION_REQUIRED",
        "NEUTRAL",
        "OTHER",
    ])("accepts %s", (conclusion) => {
        expect(
            parseWorkflowConclusion(conclusion)
        ).toBe(conclusion);
    });

    it.each([
        "QUEUED",
        "INVALID",
        "success",
        "",
        undefined,
    ])("rejects %s", (conclusion) => {
        expect(
            parseWorkflowConclusion(conclusion)
        ).toBeUndefined();
    });
});
