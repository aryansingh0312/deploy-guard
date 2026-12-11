import type { Metadata } from "next";

import { PageHeader } from "@/components/dashboard/page-header";
import { OverviewStats } from "@/components/dashboard/overview-stats";
import { CIActivityChart } from "@/components/dashboard/ci-activity-chart";
import { RecentAssessments } from "@/components/dashboard/recent-assessments";

export const metadata: Metadata = {
  title: "Overview",
};

export default function DashboardPage() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Release overview"
        description="Monitor your repositories, CI workflows and deployment risk assessments."
      />

      <OverviewStats />

      <CIActivityChart />

      <RecentAssessments />

      <p className="text-center text-xs text-muted-foreground">
        Demo workspace — all metrics and assessments
        are simulated.
      </p>
    </div>
  );
}