
export function getDurationMs(
    startedAt: Date | null,
    completedAt: Date | null
): number | null {
    if (!startedAt || !completedAt) {
        return null;
    }

    const duration =
        completedAt.getTime() - startedAt.getTime();

    return Number.isFinite(duration) && duration >= 0
        ? duration
        : null;
}

export function formatDuration(
    milliseconds: number | null
): string {
    if (
        milliseconds === null ||
        !Number.isFinite(milliseconds) ||
        milliseconds < 0
    ) {
        return "—";
    }

    const totalSeconds = Math.floor(milliseconds / 1000);

    const hours = Math.floor(totalSeconds / 3600);

    const minutes = Math.floor(
        (totalSeconds % 3600) / 60
    );

    const seconds = totalSeconds % 60;

    if (hours > 0) {
        return `${hours}h ${minutes}m ${seconds}s`;
    }

    if (minutes > 0) {
        return `${minutes}m ${seconds}s`;
    }

    return `${seconds}s`;
}

export function formatCommitSha(
    sha: string,
    length = 7
): string {
    return sha.slice(0, length);
}

export function formatDateTime(
    date: Date | null
): string {
    if (!date) {
        return "—";
    }

    return new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "UTC",
        timeZoneName: "short",
    }).format(date);
}
