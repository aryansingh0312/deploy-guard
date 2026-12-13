
interface CodeChangesProps {
    additions: number;
    deletions: number;
    changedFiles: number;
}

export function CodeChanges({
    additions,
    deletions,
    changedFiles,
}: CodeChangesProps) {
    const total = additions + deletions;

    const additionSegments =
        total > 0
            ? Math.round((additions / total) * 5)
            : 0;

    return (
        <div className="min-w-28 space-y-1.5">
            <div className="flex items-center gap-2 font-mono text-xs font-medium">
                <span className="text-emerald-600 dark:text-emerald-400">
                    +{additions.toLocaleString("en-US")}
                </span>

                <span className="text-rose-600 dark:text-rose-400">
                    -{deletions.toLocaleString("en-US")}
                </span>
            </div>

            <div
                className="flex gap-0.5"
                role="img"
                aria-label={`${additions} additions and ${deletions} deletions`}
            >
                {Array.from({ length: 5 }).map((_, index) => (
                    <span
                        key={index}
                        className={`h-2 w-3 rounded-[2px] ${
                            total === 0
                                ? "bg-muted"
                                : index < additionSegments
                                  ? "bg-emerald-500"
                                  : "bg-rose-500"
                        }`}
                    />
                ))}
            </div>

            <p className="text-xs text-muted-foreground">
                {changedFiles} {changedFiles === 1 ? "file" : "files"}
            </p>
        </div>
    );
}
