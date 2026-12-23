
import {
  LayoutDashboard,
  GitBranch,
  GitPullRequest,
  ShieldAlert,
  History,
  Network,
  Sparkles,
  Activity,
  Settings,
} from "lucide-react";

import type { LucideIcon } from "lucide-react";

export interface NavigationItem {
  title: string;
  href: string;
  icon: LucideIcon;
}

export interface NavigationGroup {
  title: string;
  items: NavigationItem[];
}

export const dashboardNavigation: NavigationGroup[] = [
  {
    title: "Workspace",
    items: [
      {
        title: "Overview",
        href: "/dashboard",
        icon: LayoutDashboard,
      },
      {
        title: "Repositories",
        href: "/dashboard/repositories",
        icon: GitBranch,
      },
      {
        title: "Pull requests",
        href: "/dashboard/pull-requests",
        icon: GitPullRequest,
      },
      {
        title: "Risk assessments",
        href: "/dashboard/assessments",
        icon: ShieldAlert,
      },
      {
        title: "CI history",
        href: "/dashboard/ci-history",
        icon: History,
      },
    ],
  },
  {
    title: "Intelligence",
    items: [
      {
        title: "Dependencies",
        href: "/dashboard/dependencies",
        icon: Network,
      },
      {
        title: "Failure investigator",
        href: "/dashboard/investigator",
        icon: Sparkles,
      },
      {
        title: "Model analytics",
        href: "/dashboard/model-analytics",
        icon: Activity,
      },
    ],
  },
  {
    title: "Preferences",
    items: [
      {
        title: "Settings",
        href: "/dashboard/settings",
        icon: Settings,
      },
    ],
  },
];
