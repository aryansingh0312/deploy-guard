
import {
  GitBranch,
  ScanLine,
  BrainCircuit,
  ShieldCheck,
  ArrowRight,
} from "lucide-react";

import { FadeIn } from "@/components/animations/fade-in";

const steps = [
  {
    number: "01",
    title: "Connect repository",
    description:
      "Connect your GitHub repository and configure access to your development workflows.",
    icon: GitBranch,
    detail: "Repository integration",
  },
  {
    number: "02",
    title: "Analyze changes",
    description:
      "Inspect code changes, dependencies, configuration files, and historical CI signals.",
    icon: ScanLine,
    detail: "Change intelligence",
  },
  {
    number: "03",
    title: "Assess risk",
    description:
      "Use machine learning and deterministic analysis to identify potential CI failures.",
    icon: BrainCircuit,
    detail: "Predictive intelligence",
  },
  {
    number: "04",
    title: "Investigate & act",
    description:
      "Review evidence-backed findings and recommendations before making release decisions.",
    icon: ShieldCheck,
    detail: "Human-reviewed decisions",
  },
];

export function Workflow() {
  return (
    <section
      id="how-it-works"
      className="relative scroll-mt-24 overflow-hidden border-y bg-muted/10 py-24 md:py-32"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-grid opacity-20 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]"
      />

      <div className="relative mx-auto max-w-7xl px-6">
        <FadeIn className="mx-auto max-w-3xl text-center">
          <span className="font-mono text-xs uppercase tracking-[0.2em] text-primary">
            How it works
          </span>

          <h2 className="mt-5 text-4xl font-semibold md:text-5xl lg:text-6xl">
            From commit to
            <span className="block text-primary">
              confidence.
            </span>
          </h2>

          <p className="mt-5 text-base leading-relaxed text-muted-foreground md:text-lg">
            Four steps to a more informed release
            decision, without disrupting your existing
            engineering workflow.
          </p>
        </FadeIn>

        <div className="mt-16 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, index) => (
            <FadeIn
              key={step.number}
              delay={index * 0.12}
              className="relative"
            >
              <article className="group relative flex h-full min-h-[280px] flex-col rounded-2xl border bg-card p-6 transition-colors hover:border-primary/30">
                <div className="flex items-center justify-between">
                  <div className="flex size-12 items-center justify-center rounded-xl border border-primary/20 bg-primary/5 text-primary">
                    <step.icon className="size-6" />
                  </div>

                  <span className="font-heading text-3xl font-semibold text-muted-foreground/30">
                    {step.number}
                  </span>
                </div>

                <h3 className="mt-6 text-lg font-semibold">
                  {step.title}
                </h3>

                <p className="mt-3 flex-1 text-sm leading-relaxed text-muted-foreground">
                  {step.description}
                </p>

                <div className="mt-6 border-t pt-4">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-primary">
                    {step.detail}
                  </span>
                </div>
              </article>

              {index < steps.length - 1 && (
                <div
                  aria-hidden="true"
                  className="absolute -right-[21px] top-1/2 z-10 hidden -translate-y-1/2 rounded-full border bg-background p-1 lg:block"
                >
                  <ArrowRight className="size-3 text-primary" />
                </div>
              )}
            </FadeIn>
          ))}
        </div>

        <p className="mt-8 text-center text-xs text-muted-foreground">
          Planned end-to-end analysis workflow
        </p>
      </div>
    </section>
  );
}
