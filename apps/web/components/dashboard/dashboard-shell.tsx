
"use client";

import {
    useEffect,
    useRef,
    useState,
} from "react";

import type { ReactNode } from "react";

import { AppSidebar } from "./app-sidebar";
import { AppHeader } from "./app-header";
import type { AuthenticatedUser } from "@/types/user";
import type { WorkspaceSummary } from "@/types/workspace";

interface DashboardShellProps {
    children: ReactNode;
    user: AuthenticatedUser;
    workspace: WorkspaceSummary;
}

export function DashboardShell({
    children,
    user,
    workspace,
}: DashboardShellProps) {
    const [collapsed, setCollapsed] = useState(false);

    const dialogRef = useRef<HTMLDialogElement>(null);

    function openMobileNavigation() {
        const dialog = dialogRef.current;

        if (dialog && !dialog.open) {
            dialog.showModal();
        }
    }

    function closeMobileNavigation() {
        dialogRef.current?.close();
    }

    useEffect(() => {
        const mediaQuery = window.matchMedia(
            "(min-width: 768px)"
        );

        function handleResize(
            event: MediaQueryListEvent
        ) {
            if (event.matches) {
                dialogRef.current?.close();
            }
        }

        mediaQuery.addEventListener(
            "change",
            handleResize
        );

        return () => {
            mediaQuery.removeEventListener(
                "change",
                handleResize
            );
        };
    }, []);

    return (
        <div className="flex h-dvh overflow-hidden bg-background">
            <a href="#dashboard-content"
                className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground">
                Skip to dashboard content
            </a>

            {/* Desktop sidebar */}
            <div className="hidden shrink-0 md:block">
                <AppSidebar
                         collapsed={collapsed}
                         workspace={workspace} />
            </div>

            {/* Mobile navigation */}
            <dialog
                ref={dialogRef}
                aria-label="Mobile dashboard navigation"
                onClick={(event) => {
                    if (event.target === event.currentTarget) {
                        closeMobileNavigation();
                    }
                }}
                className="fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-64 max-w-[85vw] overflow-hidden bg-sidebar text-sidebar-foreground backdrop:bg-black/60 md:hidden"
            >
                <div className="h-full">
                    <AppSidebar
                        workspace={workspace}
                        onNavigate={closeMobileNavigation}
                        onClose={closeMobileNavigation}
                    />
                </div>
            </dialog>

            {/* Application content */}
            <div className="flex min-w-0 flex-1 flex-col">
                <AppHeader
                    user = {user}
                    collapsed={collapsed}
                    onToggleSidebar={() =>
                        setCollapsed((previous) => !previous)
                    }
                    onOpenMobile={openMobileNavigation}
                />

                <main id="dashboard-content" tabIndex={-1}
                    className="min-h-0 flex-1 overflow-y-auto focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring">
                    <div className="mx-auto max-w-[1600px] p-4 md:p-6 lg:p-8">
                        {children}
                    </div>
                </main>
            </div>
        </div>
    );
}
