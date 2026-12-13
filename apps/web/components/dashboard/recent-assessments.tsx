import { ShieldCheck } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";

export function RecentAssessments() {
    return (
        <section className="space-y-4">
            <div>
                <h2 className="font-heading text-lg font-semibold">
                    Recent assessments
                </h2>

                <p className="mt-1 text-sm text-muted-foreground">
                    Deployment risk analysis for your workspace.
                </p>
            </div>

            <EmptyState
                icon={ShieldCheck}
                title="No risk assessments yet"
                description="Risk assessments will appear here once the deployment analysis engine is available."
            />
        </section>
    );
}