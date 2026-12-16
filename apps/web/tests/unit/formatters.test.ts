
import {
    describe,
    it,
    expect,
} from "vitest";

import {
    getDurationMs,
    formatDuration,
    formatCommitSha,
    formatDateTime,
} from "@/lib/formatters";

describe("getDurationMs", () => {
    it("calculates a valid workflow duration", () => {
        const startedAt = new Date(
            "2026-12-14T10:00:00Z"
        );

        const completedAt = new Date(
            "2026-12-14T10:02:30Z"
        );

        expect(
            getDurationMs(startedAt, completedAt)
        ).toBe(150000);
    });

    it("returns null when start time is missing", () => {
        expect(
            getDurationMs(null, new Date())
        ).toBeNull();
    });

    it("returns null when completion time is missing", () => {
        expect(
            getDurationMs(new Date(), null)
        ).toBeNull();
    });

    it("rejects negative durations", () => {
        const startedAt = new Date(
            "2026-12-14T10:05:00Z"
        );

        const completedAt = new Date(
            "2026-12-14T10:00:00Z"
        );

        expect(
            getDurationMs(startedAt, completedAt)
        ).toBeNull();
    });

    it("supports zero duration", () => {
        const timestamp = new Date(
            "2026-12-14T10:00:00Z"
        );

        expect(
            getDurationMs(timestamp, timestamp)
        ).toBe(0);
    });

    it("rejects invalid dates", () => {
        expect(
            getDurationMs(
                new Date("invalid"),
                new Date()
            )
        ).toBeNull();
    });
});

describe("formatDuration", () => {
    it.each([
        [0, "0s"],
        [1000, "1s"],
        [45000, "45s"],
        [60000, "1m 0s"],
        [154000, "2m 34s"],
        [3661000, "1h 1m 1s"],
        [1999, "1s"],
    ])(
        "formats %s milliseconds as %s",
        (milliseconds, expected) => {
            expect(
                formatDuration(milliseconds)
            ).toBe(expected);
        }
    );

    it.each([
        null,
        -1000,
        NaN,
        Infinity,
        -Infinity,
    ])(
        "rejects invalid duration %s",
        (value) => {
            expect(
                formatDuration(value)
            ).toBe("—");
        }
    );
});

describe("formatCommitSha", () => {
    it("returns seven characters by default", () => {
        expect(
            formatCommitSha("a8c21f4e89b2d6c3")
        ).toBe("a8c21f4");
    });

    it("supports a custom length", () => {
        expect(
            formatCommitSha("abcdef123456", 4)
        ).toBe("abcd");
    });

    it("handles short commit identifiers", () => {
        expect(
            formatCommitSha("abc")
        ).toBe("abc");
    });

    it("handles an empty identifier", () => {
        expect(
            formatCommitSha("")
        ).toBe("");
    });
});

describe("formatDateTime", () => {
    it("returns a placeholder for missing dates", () => {
        expect(
            formatDateTime(null)
        ).toBe("—");
    });

    it("formats timestamps using UTC", () => {
        const result = formatDateTime(
            new Date("2026-12-14T10:30:00Z")
        );

        expect(result).toContain("Dec 14");
        expect(result).toContain("2026");
        expect(result).toContain("10:30");
        expect(result).toContain("UTC");
    });
});
