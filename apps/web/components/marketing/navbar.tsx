
"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";

import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import type { AuthenticatedUser } from "@/types/user";
import { UserMenu } from "@/components/auth/user-menu";

export function Navbar({
    user = null,
}: {
    user?: AuthenticatedUser | null;
}) {
    const [open, setOpen] = useState(false);

    return (
        <header className="sticky top-0 z-50 w-full border-b border-border/60 bg-background/80 backdrop-blur-xl">
            <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
                <Logo />

                {/* Desktop navigation */}
                <nav
                    aria-label="Main navigation"
                    className="hidden items-center gap-8 md:flex"
                >
                    {siteConfig.navigation.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                        >
                            {item.title}
                        </Link>
                    ))}
                </nav>

                {/* Desktop actions */}
                <div className="hidden items-center gap-3 md:flex">
                    <ThemeToggle />

                    {user ? (
                        <>
                            <Link
                                href="/dashboard"
                                className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                            >
                                Dashboard
                                <ArrowUpRight className="size-4" />
                            </Link>

                            <UserMenu user={user} />
                        </>
                    ) : (
                        <>
                            <Link
                                href="/login"
                                className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                            >
                                Sign in
                            </Link>

                            <Link
                                href="/login"
                                className="inline-flex h-9 items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
                            >
                                Get started
                                <ArrowUpRight className="size-4" />
                            </Link>
                        </>
                    )}
                </div>

                {/* Mobile controls */}
                <div className="flex items-center gap-2 md:hidden">
                    <ThemeToggle />

                    <Button
                        variant="outline"
                        size="icon"
                        aria-label="Toggle navigation menu"
                        aria-expanded={open}
                        aria-controls="mobile-navigation"
                        onClick={() => setOpen(!open)}
                    >
                        {open ? (
                            <X className="size-5" />
                        ) : (
                            <Menu className="size-5" />
                        )}
                    </Button>
                </div>
            </div>

            {/* Mobile navigation */}
            {open && (
                <nav
                    id="mobile-navigation"
                    aria-label="Mobile navigation"
                    className="space-y-2 border-t bg-background p-4 md:hidden"
                >
                    {siteConfig.navigation.map((item) => (
                        <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setOpen(false)}
                            className="block rounded-lg px-4 py-3 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                        >
                            {item.title}
                        </Link>
                    ))}

                    {/* Authentication buttons */}
                    <div className="space-y-2 border-t pt-4">
                        {user ? (
                            <Link
                                href="/dashboard"
                                onClick={() => setOpen(false)}
                                className="block rounded-lg bg-primary px-4 py-3 text-center text-sm font-medium text-primary-foreground"
                            >
                                Dashboard
                            </Link>
                        ) : (
                            <>
                                <Link
                                    href="/login"
                                    onClick={() => setOpen(false)}
                                    className="block rounded-lg px-4 py-3 text-center text-sm font-medium transition-colors hover:bg-accent"
                                >
                                    Sign in
                                </Link>

                                <Link
                                    href="/login"
                                    onClick={() => setOpen(false)}
                                    className="block rounded-lg bg-primary px-4 py-3 text-center text-sm font-medium text-primary-foreground"
                                >
                                    Get started
                                </Link>
                            </>
                        )}
                    </div>
                </nav>
            )}
        </header>
    );
}
