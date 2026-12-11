
import Link from "next/link";

import { ArrowUpRight } from "lucide-react";

import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";

const footerGroups = [
    {
        title: "Platform",
        links: [
            { label: "Features", href: "/#features" },
            { label: "Product preview", href: "/#platform" },
            { label: "How it works", href: "/#how-it-works" },
        ],
    },
    {
        title: "Explore",
        links: [
            { label: "Dashboard", href: "/dashboard" },
            { label: "Interactive demo", href: "/#platform" },
        ],
    },
    {
        title: "Project",
        links: [
            { label: "About DeployGuard", href: "/" },
            { label: "Capabilities", href: "/#features" },
        ],
    },
];

export function Footer() {
    return (
        <footer className="border-t bg-muted/10">
            <div className="mx-auto max-w-7xl px-6 pb-8 pt-16">
                <div className="grid gap-12 lg:grid-cols-[1.4fr_2fr]">

                    {/* Brand information */}
                    <div>
                        <Logo />

                        <p className="mt-5 max-w-xs text-sm leading-relaxed text-muted-foreground">
                            AI-powered deployment risk intelligence
                            for modern engineering teams.
                        </p>

                        <div className="mt-6 inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1.5 text-xs text-muted-foreground">
                            <span className="size-2 rounded-full bg-primary" />

                            Currently in development
                        </div>
                    </div>

                    {/* Footer navigation */}
                    <div className="grid grid-cols-2 gap-8 sm:grid-cols-3">
                        {footerGroups.map((group) => (
                            <nav
                                key={group.title}
                                aria-label={`${group.title} footer navigation`}
                            >
                                <h3 className="text-sm font-semibold">
                                    {group.title}
                                </h3>

                                <ul className="mt-5 space-y-3">
                                    {group.links.map((link) => (
                                        <li key={link.label}>
                                            <Link
                                                href={link.href}
                                                className="group inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
                                            >
                                                {link.label}

                                                <ArrowUpRight className="size-3 opacity-0 transition-opacity group-hover:opacity-100" />
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </nav>
                        ))}
                    </div>
                </div>

                {/* Bottom bar */}
                <div className="mt-14 flex flex-wrap items-center justify-between gap-4 border-t pt-6">
                    <p className="text-xs text-muted-foreground">
                        © 2026 DeployGuard. All rights reserved.
                    </p>

                    <div className="flex items-center gap-4">
                        <span className="hidden font-mono text-[10px] text-muted-foreground sm:inline">
                            ENGINEERING WITH CONFIDENCE
                        </span>

                        <ThemeToggle />
                    </div>
                </div>
            </div>
        </footer>
    );
}
