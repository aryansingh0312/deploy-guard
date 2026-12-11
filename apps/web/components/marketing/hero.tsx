
import Link from "next/link";

import {
  ArrowUpRight,
  Sparkles,
  Play,
  GitBranch,
  BrainCircuit,
} from "lucide-react";

import { FadeIn } from "@/components/animations/fade-in";

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden">
      {/* Decorative background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-grid opacity-30 [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]"
      />

      {/* Ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-48 left-1/2 -z-10 h-[500px] w-full max-w-[900px] -translate-x-1/2 rounded-full bg-primary/10 blur-[140px]"
      />

      <div className="mx-auto flex max-w-7xl flex-col items-center px-6 pb-20 pt-24 text-center md:pt-32 lg:pt-40">

        {/* Announcement badge */}
        <FadeIn>
          <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-4 py-2 text-xs font-medium text-primary">
            <Sparkles className="size-3.5" />
            Introducing intelligent release analysis
          </div>
        </FadeIn>

        {/* Main heading */}
        <FadeIn delay={0.1}>
          <h1 className="mt-8 max-w-5xl font-heading text-5xl font-semibold leading-[1.05] tracking-[-0.05em] sm:text-6xl md:text-7xl lg:text-8xl">
            Ship with confidence.

            <span className="mt-2 block text-primary">
              Not with uncertainty.
            </span>
          </h1>
        </FadeIn>

        {/* Supporting description */}
        <FadeIn delay={0.2}>
          <p className="mx-auto mt-7 max-w-2xl text-base leading-relaxed text-muted-foreground md:text-lg">
            Predict CI failures, understand code changes,
            and uncover release risks before they
            become problems.
          </p>
        </FadeIn>

        {/* CTA buttons */}
        <FadeIn delay={0.3}>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dashboard"
              className="group inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Get started

              <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none" />
            </Link>

            <Link
              href="#platform"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border bg-card/50 px-6 text-sm font-medium transition-colors hover:bg-accent"
            >
              <Play className="size-4" />
              Explore platform
            </Link>
          </div>
        </FadeIn>

        {/* Platform highlights */}
        <FadeIn delay={0.4}>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-xs text-muted-foreground sm:text-sm">
            <span className="flex items-center gap-2">
              <GitBranch className="size-4" />
              GitHub integration
            </span>

            <span className="flex items-center gap-2">
              <BrainCircuit className="size-4" />
              Explainable AI
            </span>
          </div>
        </FadeIn>
      </div>
    </section>
  );
}
