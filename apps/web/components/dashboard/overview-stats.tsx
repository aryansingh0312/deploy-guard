import {
  GitBranch,
  Activity,
  ShieldAlert,
  CheckCircle,
} from "lucide-react";

import { MetricCard } from "./metric-card";
import { overviewStats } from "@/data/mock-overview";

export function OverviewStats() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <MetricCard
        title="Repositories"
        value={overviewStats.repositories}
        description="Connected repositories"
        icon={GitBranch}
      />

      <MetricCard
        title="Assessments"
        value={overviewStats.assessments}
        description="Total risk assessments"
        icon={Activity}
      />

      <MetricCard
        title="High risk"
        value={overviewStats.highRisk}
        description="Assessments requiring review"
        icon={ShieldAlert}
        valueClassName="text-danger"
      />

      <MetricCard
        title="CI success rate"
        value={`${overviewStats.ciSuccessRate}%`}
        description="Illustrative overall success rate"
        icon={CheckCircle}
        valueClassName="text-success"
      />
    </div>
  );
}