
import {
  BrainCircuit,
  GitPullRequest,
  Network,
  Sparkles,
  Activity,
  GitBranch,
} from "lucide-react";

import { FadeIn } from "@/components/animations/fade-in";

import { FeatureCard } from "./features/feature-card";
import { PredictiveVisual } from "./features/predictive-visual";
import { CodeDiffVisual } from "./features/code-diff-visual";
import { DependencyVisual } from "./features/dependency-visual";
import { InvestigatorVisual } from "./features/investigator-visual";
import { AnalyticsVisual } from "./features/analytics-visual";
import { GithubVisual } from "./features/github-visual";

export function Features() {
  return (
    <section
      id="features"
      className="scroll-mt-24 py-24 md:py-32"
    >
      <div className="mx-auto max-w-7xl px-6">
        <FadeIn className="mx-auto mb-14 max-w-3xl text-center">
          <span className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
            Platform capabilities
          </span>

          <h2 className="mt-5 text-4xl font-semibold tracking-tight md:text-5xl lg:text-6xl">
            Intelligence at
            <span className="block text-primary">
              every release.
            </span>
          </h2>

          <p className="mt-5 text-base leading-relaxed text-muted-foreground md:text-lg">
            Understand what changed, what could fail,
            and what needs attention before your next
            deployment.
          </p>
        </FadeIn>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <FadeIn className="md:col-span-2">
            <FeatureCard
              title="Predictive intelligence"
              description="Identify potential CI failures using historical signals and machine learning."
              icon={BrainCircuit}
              className="h-full"
            >
              <PredictiveVisual />
            </FeatureCard>
          </FadeIn>

          <FadeIn delay={0.1}>
            <FeatureCard
              title="Code change analysis"
              description="Understand code changes that may introduce release risks."
              icon={GitPullRequest}
              className="h-full"
            >
              <CodeDiffVisual />
            </FeatureCard>
          </FadeIn>

          <FadeIn>
            <FeatureCard
              title="Dependency mapping"
              description="Visualize relationships and potential downstream impacts."
              icon={Network}
              className="h-full"
            >
              <DependencyVisual />
            </FeatureCard>
          </FadeIn>

          <FadeIn
            delay={0.1}
            className="md:col-span-2"
          >
            <FeatureCard
              title="AI investigator"
              description="Investigate release risks and generate evidence-backed recommendations."
              icon={Sparkles}
              className="h-full"
            >
              <InvestigatorVisual />
            </FeatureCard>
          </FadeIn>

          <FadeIn className="md:col-span-2">
            <FeatureCard
              title="Deployment analytics"
              description="Explore historical CI activity and identify recurring risk patterns."
              icon={Activity}
              className="h-full"
            >
              <AnalyticsVisual />
            </FeatureCard>
          </FadeIn>

          <FadeIn delay={0.1}>
            <FeatureCard
              title="GitHub integration"
              description="Bring release intelligence directly into your pull request workflow."
              icon={GitBranch}
              className="h-full"
            >
              <GithubVisual />
            </FeatureCard>
          </FadeIn>
        </div>

        <p className="mt-6 text-center text-xs text-muted-foreground">
          Planned platform capabilities — all visualizations
          are illustrative.
        </p>
      </div>
    </section>
  );
}
