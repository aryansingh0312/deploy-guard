"use client";

import {
  PanelLeft,
  Menu,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { Breadcrumbs } from "./breadcrumbs";
import { UserMenu } from "@/components/auth/user-menu";
import type { AuthenticatedUser } from "@/types/user";

interface AppHeaderProps {
  user: AuthenticatedUser;  
  collapsed: boolean;
  onToggleSidebar: () => void;
  onOpenMobile: () => void;
}

export function AppHeader({
  collapsed,
  onToggleSidebar,
  onOpenMobile,
  user,
}: AppHeaderProps) {
  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-4 border-b bg-background/90 px-4 backdrop-blur-xl md:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={onToggleSidebar}
          aria-label="Toggle sidebar"
          aria-expanded={!collapsed}
          className="hidden md:inline-flex"
        >
          <PanelLeft className="size-5" />
        </Button>

        <Button
          variant="ghost"
          size="icon"
          onClick={onOpenMobile}
          aria-label="Open navigation"
          aria-haspopup="dialog"
          className="md:hidden"
        >
          <Menu className="size-5" />
        </Button>

        <div className="h-5 w-px bg-border" />

        <Breadcrumbs />
      </div>

      <div className="flex shrink-0 items-center gap-3">
        <span className="hidden rounded-full border bg-muted px-3 py-1 text-xs text-muted-foreground sm:inline">
          Development
        </span>

        <ThemeToggle />
        <UserMenu user={user} />
      </div>
    </header>
  );
}
