import type { ReactNode } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { SettingsNavigation } from "@/components/settings/settings-navigation";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Settings"
        description="Manage your workspace and personal profile."
      />
      <SettingsNavigation />
      {children}
    </div>
  );
}
