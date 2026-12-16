"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";

const pages = [
  { label: "General", segment: null, href: "/dashboard/settings" },
  { label: "Account", segment: "account", href: "/dashboard/settings/account" },
  { label: "Integrations", segment: "integrations", href: "/dashboard/settings/integrations" },
];

export function SettingsNavigation() {
  const segment = useSelectedLayoutSegment();

  return (
    <nav aria-label="Settings" className="flex flex-wrap gap-x-3 border-b sm:gap-x-5">
      {pages.map((page) => (
        <Link
          key={page.href}
          href={page.href}
          aria-current={segment === page.segment ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent px-1 py-3 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:border-primary aria-[current=page]:text-foreground"
        >
          {page.label}
        </Link>
      ))}
    </nav>
  );
}
