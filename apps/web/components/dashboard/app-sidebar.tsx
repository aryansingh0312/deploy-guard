
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { ShieldCheck, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { dashboardNavigation } from "@/config/dashboard";
import type { WorkspaceSummary } from "@/types/workspace";

interface AppSidebarProps {
    collapsed?: boolean;
    onNavigate?: () => void;
    onClose?: () => void;
    workspace: WorkspaceSummary;
}

export function AppSidebar({
    collapsed = false,
    onNavigate,
    onClose,
    workspace,
}: AppSidebarProps) {
    const pathname = usePathname();

    return (
        <aside
            className={cn(
                "flex h-full min-h-0 flex-col border-r bg-sidebar text-sidebar-foreground",
                collapsed ? "w-18" : "w-64 max-w-full"
            )}
        >
            {/* Brand */}
            <div
                className={cn(
                    "flex h-16 shrink-0 items-center border-b px-4",
                    collapsed
                        ? "justify-center"
                        : "justify-between"
                )}
            >
                <Link
                    href="/"
                    aria-label="DeployGuard home"
                    className="flex items-center gap-2.5"
                >
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                        <ShieldCheck className="size-5" />
                    </div>

                    {!collapsed && (
                        <span className="font-heading text-lg font-bold tracking-tight">
                            Deploy
                            <span className="text-primary">Guard</span>
                        </span>
                    )}
                </Link>

                {onClose && (
                    <button
                        onClick={onClose}
                        aria-label="Close navigation"
                        className="rounded-md p-1.5 hover:bg-accent"
                    >
                        <X className="size-5" />
                    </button>
                )}
            </div>

            {/* Navigation */}
            <nav
                aria-label="Dashboard navigation"
                className="flex-1 space-y-6 overflow-y-auto p-3"
            >
                {dashboardNavigation.map((group) => (
                    <div key={group.title}>
                        {!collapsed && (
                            <p className="mb-2 px-3 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                                {group.title}
                            </p>
                        )}

                        <div className="space-y-1">
                            {group.items.map((item) => {
                                const isActive =
                                    item.href === "/dashboard"
                                        ? pathname === item.href
                                        : pathname === item.href ||
                                        pathname.startsWith(
                                            `${item.href}/`
                                        );

                                return (
                                    <Link
                                        key={item.href}
                                        href={item.href}
                                        onClick={onNavigate}
                                        title={
                                            collapsed ? item.title : undefined
                                        }
                                        aria-label={item.title}
                                        aria-current={
                                            isActive ? "page" : undefined
                                        }
                                        className={cn(
                                            "flex h-10 items-center gap-3 rounded-lg text-sm font-medium transition-colors",
                                            collapsed
                                                ? "justify-center px-0"
                                                : "px-3",
                                            isActive
                                                ? "bg-primary/10 text-primary"
                                                : "text-muted-foreground hover:bg-accent hover:text-foreground"
                                        )}
                                    >
                                        <item.icon className="size-4 shrink-0" />

                                        {!collapsed && (
                                            <span className="truncate">
                                                {item.title}
                                            </span>
                                        )}
                                    </Link>
                                );
                            })}
                        </div>
                    </div>
                ))}
            </nav>

            <div className="mt-auto border-t p-3">
                <div className="flex items-center gap-3 rounded-lg p-2">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-sm font-semibold text-primary">
                        {workspace.name.slice(0, 2).toUpperCase()}
                    </div>

                    {!collapsed && (
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">
                                {workspace.name}
                            </p>

                            <p className="text-xs capitalize text-muted-foreground">
                                {workspace.role.toLowerCase()}
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </aside>
    );
}
