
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
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card px-4 py-3">
            <p role="status" className="text-sm text-muted-foreground">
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
                className="flex max-w-full flex-wrap items-center gap-1"
            >
                {page > 1 ? (
                    <Link
                        href={createPageUrl(page - 1)}
                        scroll={false}
                        aria-label="Previous page"
                        className={buttonVariants({ variant: "outline", size: "icon" })}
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

                <span aria-current="page" className="px-2 text-sm tabular-nums sm:hidden">
                    Page {page} of {totalPages}
                </span>
                {visiblePages.map((number, index) => (
                    <div
                        key={number}
                        className="hidden items-center gap-1 sm:flex"
                    >
                        {index > 0 &&
                            number - visiblePages[index - 1] > 1 && (
                                <span className="px-1 text-muted-foreground">
                                    …
                                </span>
                            )}

                        <Link
                            href={createPageUrl(number)}
                            aria-label={"Page " + number}
                            scroll={false}
                            aria-current={
                                number === page ? "page" : undefined
                            }
                            className={cn(
                                "flex h-9 min-w-9 items-center justify-center rounded-md px-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring",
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
                        className={buttonVariants({ variant: "outline", size: "icon" })}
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
