
"use client";

import Link from "next/link";
import {
  ChevronDown,
  House,
  LogOut,
  Settings,
} from "lucide-react";
import { useFormStatus } from "react-dom";

import { logout } from "@/actions/auth";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar";

import type { AuthenticatedUser } from "@/types/user";

interface UserMenuProps {
  user: AuthenticatedUser;
}

function getInitials(name?: string | null) {
  if (!name?.trim()) return "U";

  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();
}

function LogoutButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
    >
      <LogOut className="size-4" />

      {pending ? "Signing out..." : "Sign out"}
    </button>
  );
}

export function UserMenu({ user }: UserMenuProps) {
  const initials = getInitials(user.name);

  return (
    <details className="group relative">

      {/* Dropdown trigger */}
      <summary
        aria-label="User account"
        className="flex cursor-pointer list-none items-center gap-2 rounded-lg p-1 transition-colors hover:bg-accent [&::-webkit-details-marker]:hidden"
      >
        <Avatar className="size-8">
          <AvatarImage
            src={user.image ?? undefined}
            alt={user.name ?? "User avatar"}
          />

          <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
            {initials}
          </AvatarFallback>
        </Avatar>

        <ChevronDown className="hidden size-3.5 text-muted-foreground transition-transform group-open:rotate-180 sm:block" />
      </summary>

      {/* Dropdown content */}
      <div className="absolute right-0 top-full z-50 mt-3 w-64 max-w-[calc(100vw-2rem)] rounded-xl border bg-popover p-2 text-popover-foreground shadow-xl">

        {/* User identity */}
        <div className="flex items-center gap-3 p-3">
          <Avatar className="size-10">
            <AvatarImage
              src={user.image ?? undefined}
              alt={user.name ?? "User avatar"}
            />

            <AvatarFallback className="bg-primary/10 font-semibold text-primary">
              {initials}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">
              {user.name ?? "Developer"}
            </p>

            <p className="truncate text-xs text-muted-foreground">
              {user.email ?? "GitHub account"}
            </p>
          </div>
        </div>

        <div className="my-1 border-t" />

        {/* Navigation */}
        <Link
          href="/dashboard/settings"
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-accent"
        >
          <Settings className="size-4" />
          Settings
        </Link>

        <Link
          href="/"
          className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors hover:bg-accent"
        >
          <House className="size-4" />
          Back to homepage
        </Link>

        <div className="my-1 border-t" />

        {/* Logout */}
        <form action={logout}>
          <LogoutButton />
        </form>

      </div>
    </details>
  );
}
