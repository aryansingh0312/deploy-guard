
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/dashboard/page-header";
import { OverviewStats } from "@/components/dashboard/overview-stats";
import { CIActivityChart } from "@/components/dashboard/ci-activity-chart";
import { RecentAssessments } from "@/components/dashboard/recent-assessments";

import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import {
    getDashboardStats,
    getCIActivity,
} from "@/lib/dal/dashboard";

import DashboardLoading from "./loading";

export const metadata: Metadata = {
    title: "Overview",
};

async function DashboardContent() {
    const workspace = await getCurrentWorkspace();

    const [stats, ciActivity] = await Promise.all([
        getDashboardStats(workspace.id),
        getCIActivity(workspace.id),
    ]);

    return (
        <div className="space-y-6">
            <PageHeader
                title="Release overview"
                description="Monitor your engineering workspace and CI pipeline health."
            />

            <OverviewStats stats={stats} />

            <CIActivityChart data={ciActivity} />

            <RecentAssessments />
        </div>
    );
}

export default function DashboardPage() {
    return (
        <Suspense fallback={<DashboardLoading />}>
            <DashboardContent />
        </Suspense>
    );
}
