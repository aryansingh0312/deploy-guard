
"use client";

import { useState } from "react";

import {
  ShieldCheck,
  ShieldAlert,
  FileCode,
  Activity,
  GitBranch,
  GitPullRequest,
  LayoutDashboard,
  BrainCircuit,
  Settings,
  Lock,
} from "lucide-react";

import { FadeIn } from "@/components/animations/fade-in";

import { MetricCard } from "@/components/dashboard/metric-card";
import { RiskBadge } from "@/components/dashboard/risk-badge";
import { RiskChart } from "@/components/dashboard/risk-chart";
import { InvestigationPanel } from "@/components/dashboard/investigation-panel";

import { mockDeployments } from "@/data/mock-deployments";
import { getRiskLevel, riskStyles } from "@/lib/risk";

const sidebarIcons = [
  LayoutDashboard,
  GitPullRequest,
  GitBranch,
  Activity,
  BrainCircuit,
  Settings,
];

export function ProductPreview() {
  const [selectedId, setSelectedId] = useState(
    mockDeployments[0].id
  );

  const deployment =
    mockDeployments.find(
      (item) => item.id === selectedId
    ) ?? mockDeployments[0];

  const riskLevel = getRiskLevel(
    deployment.riskScore
  );

  return (
    <section
      id="platform"
      className="relative scroll-mt-24 px-4 pb-24 sm:px-6"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-20 mx-auto h-96 max-w-5xl rounded-full bg-primary/10 blur-[120px]"
      />

      <FadeIn className="relative mx-auto max-w-6xl">
        <div className="overflow-hidden rounded-2xl border bg-background shadow-2xl">

          {/* Browser frame */}
          <div className="flex items-center gap-3 border-b bg-muted/40 px-4 py-3">
            <div
              aria-hidden="true"
              className="flex gap-1.5"
            >
              <span className="size-2.5 rounded-full bg-rose-400" />
              <span className="size-2.5 rounded-full bg-amber-400" />
              <span className="size-2.5 rounded-full bg-emerald-400" />
            </div>

            <div className="mx-auto flex items-center gap-2 rounded-md border bg-background px-3 py-1.5 font-mono text-[10px] text-muted-foreground sm:text-xs">
              <Lock className="size-3" />
              DeployGuard / Preview
            </div>
          </div>

          <div className="flex">

            {/* Decorative sidebar */}
            <aside
              aria-hidden="true"
              className="hidden w-16 shrink-0 flex-col items-center gap-6 border-r bg-muted/20 py-5 sm:flex"
            >
              <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <ShieldCheck className="size-5" />
              </div>

              {sidebarIcons.map((Icon, index) => (
                <div
                  key={index}
                  className={
                    index === 0
                      ? "rounded-lg bg-primary/10 p-2 text-primary"
                      : "p-2 text-muted-foreground"
                  }
                >
                  <Icon className="size-5" />
                </div>
              ))}
            </aside>

            {/* Main dashboard */}
            <div className="min-w-0 flex-1 space-y-5 p-4 md:p-6">

              {/* Dashboard heading */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
                    Workspace / Overview
                  </p>

                  <h2 className="mt-1 text-xl font-semibold md:text-2xl">
                    Release intelligence
                  </h2>
                </div>

                <span className="rounded-full border bg-muted px-3 py-1 text-xs text-muted-foreground">
                  Demo mode
                </span>
              </div>

              {/* Repository selection */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-3">
                <div className="space-y-2">
                  <label
                    htmlFor="preview-repository"
                    className="text-xs text-muted-foreground"
                  >
                    Repository
                  </label>

                  <select
                    id="preview-repository"
                    value={selectedId}
                    onChange={(event) =>
                      setSelectedId(event.target.value)
                    }
                    className="block max-w-full rounded-md border bg-background px-3 py-2 font-mono text-xs"
                  >
                    {mockDeployments.map((item) => (
                      <option
                        key={item.id}
                        value={item.id}
                      >
                        {item.repository}
                      </option>
                    ))}
                  </select>

                  <p className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted-foreground">
                    <GitBranch className="size-3" />

                    {deployment.branch}
                    {" / "}
                    PR #{deployment.pullRequest}
                    {" / "}
                    {deployment.commitHash}
                  </p>
                </div>

                <RiskBadge level={riskLevel} />
              </div>

              {/* Metric cards */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <MetricCard
                  title="Risk score"
                  value={`${deployment.riskScore}/100`}
                  description="Illustrative assessment"
                  icon={ShieldAlert}
                  valueClassName={riskStyles[riskLevel]}
                />

                <MetricCard
                  title="Changed files"
                  value={deployment.changedFiles}
                  description="Current pull request"
                  icon={FileCode}
                />

                <MetricCard
                  title="Risk signals"
                  value={deployment.findings.length}
                  description="Detected findings"
                  icon={Activity}
                  valueClassName="text-warning"
                />
              </div>

              {/* Analytics and investigation */}
              <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
                <RiskChart
                  data={deployment.riskTrend}
                />

                <InvestigationPanel
                  findings={deployment.findings}
                  recommendation={
                    deployment.recommendation
                  }
                />
              </div>
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-muted-foreground">
          Interactive product preview — all data is simulated.
        </p>
      </FadeIn>
    </section>
  );
}
