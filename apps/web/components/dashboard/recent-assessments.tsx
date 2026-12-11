import Link from "next/link";

import {
  GitPullRequest,
  ArrowUpRight,
} from "lucide-react";

import { mockDeployments } from "@/data/mock-deployments";
import { getRiskLevel } from "@/lib/risk";
import { RiskBadge } from "./risk-badge";

export function RecentAssessments() {
  return (
    <section className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
        <div>
          <h2 className="text-lg font-semibold">
            Recent assessments
          </h2>

          <p className="mt-1 text-xs text-muted-foreground">
            Latest illustrative release risk reports
          </p>
        </div>

        <Link
          href="/dashboard/assessments"
          className="flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          View all
          <ArrowUpRight className="size-3.5" />
        </Link>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/30 text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="px-5 py-3 font-medium">
                Repository
              </th>

              <th scope="col" className="px-5 py-3 font-medium">
                Risk score
              </th>

              <th scope="col" className="px-5 py-3 font-medium">
                Status
              </th>
            </tr>
          </thead>

          <tbody>
            {mockDeployments.map((deployment) => (
              <tr
                key={deployment.id}
                className="border-b transition-colors last:border-0 hover:bg-muted/20"
              >
                <td className="whitespace-nowrap px-5 py-4">
                  <div className="flex items-center gap-3">
                    <GitPullRequest className="size-4 text-muted-foreground" />

                    <div>
                      <p className="font-medium">
                        {deployment.repository}
                      </p>

                      <p className="mt-1 font-mono text-xs text-muted-foreground">
                        PR #{deployment.pullRequest}
                      </p>
                    </div>
                  </div>
                </td>

                <td className="px-5 py-4 font-mono text-xs">
                  {deployment.riskScore}/100
                </td>

                <td className="whitespace-nowrap px-5 py-4">
                  <RiskBadge
                    level={getRiskLevel(
                      deployment.riskScore
                    )}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}