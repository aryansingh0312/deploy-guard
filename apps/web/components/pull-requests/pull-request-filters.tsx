
"use client";

import {
    useEffect,
    useRef,
    useState,
    useTransition,
} from "react";

import {
    usePathname,
    useRouter,
    useSearchParams,
} from "next/navigation";

import {
    Search,
    X,
    LoaderCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";

interface RepositoryOption {
    id: string;
    name: string;
}

interface PullRequestFiltersProps {
    repositories: RepositoryOption[];
}

export function PullRequestFilters({
    repositories,
}: PullRequestFiltersProps) {
    const router = useRouter();
    const pathname = usePathname();
    const searchParams = useSearchParams();

    const query = searchParams.get("q") ?? "";

    const [search, setSearch] = useState(query);
    const [isPending, startTransition] = useTransition();

    const timer = useRef<
        ReturnType<typeof setTimeout> | null
    >(null);

    const latestParams = useRef(searchParams.toString());

    useEffect(() => {
        latestParams.current = searchParams.toString();
    }, [searchParams]);

    useEffect(() => {
        return () => {
            if (timer.current) {
                clearTimeout(timer.current);
            }
        };
    }, []);

    function cancelSearch() {
        if (timer.current) {
            clearTimeout(timer.current);
            timer.current = null;
        }
    }

    function updateFilters(
        values: Record<string, string>
    ) {
        const params = new URLSearchParams(
            latestParams.current
        );

        for (const [key, value] of Object.entries(values)) {
            if (value && value !== "ALL") {
                params.set(key, value);
            } else {
                params.delete(key);
            }
        }

        params.delete("page");

        latestParams.current = params.toString();

        const url = params.size
            ? `${pathname}?${params.toString()}`
            : pathname;

        startTransition(() => {
            router.replace(url, {
                scroll: false,
            });
        });
    }

    function handleSearch(value: string) {
        setSearch(value);
        cancelSearch();

        timer.current = setTimeout(() => {
            updateFilters({
                q: value.trim(),
            });

            timer.current = null;
        }, 400);
    }

    function handleFilter(key: string, value: string) {
        cancelSearch();

        updateFilters({
            q: search.trim(),
            [key]: value,
        });
    }

    function resetFilters() {
        cancelSearch();
        setSearch("");
        latestParams.current = "";

        startTransition(() => {
            router.replace(pathname, {
                scroll: false,
            });
        });
    }

    const hasFilters =
        Boolean(search) ||
        searchParams.has("state") ||
        searchParams.has("repository");

    const selectClassName =
        "h-10 rounded-lg border bg-background px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

    return (
        <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 xl:flex-row xl:items-center">
            <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

                <input
                    type="search"
                    aria-label="Search pull requests"
                    placeholder="Search title, author or PR number..."
                    value={search}
                    maxLength={200}
                    onChange={(event) =>
                        handleSearch(event.target.value)
                    }
                    className="h-10 w-full rounded-lg border bg-background pl-9 pr-10 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
                />

                {isPending && (
                    <LoaderCircle className="absolute right-3 top-1/2 size-4 -translate-y-1/2 motion-safe:animate-spin text-muted-foreground" />
                )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
                <select
                    aria-label="Filter by status"
                    value={searchParams.get("state") ?? "ALL"}
                    onChange={(event) =>
                        handleFilter("state", event.target.value)
                    }
                    className={selectClassName}
                >
                    <option value="ALL">All statuses</option>
                    <option value="OPEN">Open</option>
                    <option value="MERGED">Merged</option>
                    <option value="CLOSED">Closed</option>
                </select>

                <select
                    aria-label="Filter by repository"
                    value={
                        searchParams.get("repository") ?? "ALL"
                    }
                    onChange={(event) =>
                        handleFilter(
                            "repository",
                            event.target.value
                        )
                    }
                    className={`${selectClassName} max-w-56`}
                >
                    <option value="ALL">
                        All repositories
                    </option>

                    {repositories.map((repository) => (
                        <option
                            key={repository.id}
                            value={repository.id}
                        >
                            {repository.name}
                        </option>
                    ))}
                </select>

                {hasFilters && (
                    <Button
                        variant="ghost"
                        onClick={resetFilters}
                    >
                        <X className="size-4" />
                        Reset
                    </Button>
                )}
            </div>
        </div>
    );
}
