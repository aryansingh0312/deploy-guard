
"use client";

import Link from "next/link";

import {
    usePathname,
    useSearchParams,
} from "next/navigation";

import {
    ChevronLeft,
    ChevronRight,
} from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PaginationProps {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
}

export function Pagination({
    page,
    pageSize,
    total,
    totalPages,
}: PaginationProps) {
    const pathname = usePathname();
    const searchParams = useSearchParams();

    if (total === 0) {
        return null;
    }

    const start = (page - 1) * pageSize + 1;
    const end = Math.min(page * pageSize, total);

    function createPageUrl(pageNumber: number) {
        const params = new URLSearchParams(
            searchParams.toString()
        );

        if (pageNumber === 1) {
            params.delete("page");
        } else {
            params.set("page", String(pageNumber));
        }

        return params.size
            ? `${pathname}?${params.toString()}`
            : pathname;
    }

    const visiblePages = Array.from(
        new Set([
            1,
            page - 1,
            page,
            page + 1,
            totalPages,
        ])
    )
        .filter((number) => number >= 1 && number <= totalPages)
        .sort((a, b) => a - b);

    return (
        <div className="flex flex-col gap-4 rounded-xl border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
                Showing{" "}
                <span className="font-medium text-foreground">
                    {start}–{end}
                </span>{" "}
                of{" "}
                <span className="font-medium text-foreground">
                    {total}
                </span>{" "}
                results
            </p>

            <nav
                aria-label="Pagination"
                className="flex items-center gap-1"
            >
                {page > 1 ? (
                    <Link
    href={createPageUrl(page - 1)}
    scroll={false}
    aria-label="Previous page"
    className={buttonVariants({
        variant: "outline",
        size: "icon",
    })}
>
    <ChevronLeft className="size-4" />
</Link>
                ) : (
                    <Button
                        variant="outline"
                        size="icon"
                        disabled
                        aria-label="Previous page"
                    >
                        <ChevronLeft className="size-4" />
                    </Button>
                )}

                {visiblePages.map((number, index) => (
                    <div
                        key={number}
                        className="flex items-center gap-1"
                    >
                        {index > 0 &&
                            number - visiblePages[index - 1] > 1 && (
                                <span className="px-1 text-muted-foreground">
                                    …
                                </span>
                            )}

                        <Link
                            href={createPageUrl(number)}
                            scroll={false}
                            aria-current={
                                number === page ? "page" : undefined
                            }
                            className={cn(
                                "flex size-9 items-center justify-center rounded-md text-sm font-medium transition-colors",
                                number === page
                                    ? "bg-primary text-primary-foreground"
                                    : "hover:bg-accent hover:text-accent-foreground"
                            )}
                        >
                            {number}
                        </Link>
                    </div>
                ))}

                {page < totalPages ? (
                    <Link
    href={createPageUrl(page + 1)}
    scroll={false}
    aria-label="Next page"
    className={buttonVariants({
        variant: "outline",
        size: "icon",
    })}
>
    <ChevronRight className="size-4" />
</Link>
                ) : (
                    <Button
                        variant="outline"
                        size="icon"
                        disabled
                        aria-label="Next page"
                    >
                        <ChevronRight className="size-4" />
                    </Button>
                )}
            </nav>
        </div>
    );
}
