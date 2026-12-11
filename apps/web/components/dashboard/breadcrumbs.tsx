"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight } from "lucide-react";

import { dashboardNavigation } from "@/config/dashboard";

const navigationItems = dashboardNavigation.flatMap(
  (group) => group.items
);

export function Breadcrumbs() {
  const pathname = usePathname();

  const currentItem = navigationItems.find(
    (item) =>
      item.href === pathname ||
      (item.href !== "/dashboard" &&
        pathname.startsWith(`${item.href}/`))
  );

  return (
    <nav
      aria-label="Breadcrumb"
      className="flex min-w-0 items-center gap-2 text-sm"
    >
      <Link
        href="/dashboard"
        className="hidden text-muted-foreground transition-colors hover:text-foreground sm:inline"
      >
        Workspace
      </Link>

      <ChevronRight className="hidden size-3.5 shrink-0 text-muted-foreground sm:block" />

      <span
        aria-current="page"
        className="truncate font-medium"
      >
        {currentItem?.title ?? "Overview"}
      </span>
    </nav>
  );
}