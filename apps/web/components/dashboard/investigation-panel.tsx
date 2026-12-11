import { Sparkles, CircleAlert } from "lucide-react";

import type { RiskFinding } from "@/types/deployment";
import { RiskBadge } from "./risk-badge";

interface InvestigationPanelProps {
  findings: RiskFinding[];
  recommendation: string;
}

export function InvestigationPanel({
  findings,
  recommendation,
}: InvestigationPanelProps) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2">
        <Sparkles className="size-4 text-primary" />

        <h3 className="text-sm font-semibold">
          AI investigation
        </h3>
      </div>

      <p className="mt-2 text-xs text-muted-foreground">
        Simulated analysis results
      </p>

      <div className="mt-4 rounded-lg border border-primary/20 bg-primary/5 p-3">
        <p className="text-xs font-medium text-primary">
          Recommendation
        </p>

        <p className="mt-2 text-sm leading-relaxed">
          {recommendation}
        </p>
      </div>

      <div className="mt-4 space-y-3">
        {findings.map((finding) => (
          <div
            key={finding.id}
            className="flex items-start gap-2 border-b pb-3 last:border-0 last:pb-0"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-muted-foreground" />

            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium">
                {finding.title}
              </p>

              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                {finding.description}
              </p>

              <div className="mt-2">
                <RiskBadge level={finding.severity} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}