
import Link from "next/link";

import {
  ArrowUpRight,
  ShieldCheck,
  GitBranch,
} from "lucide-react";

import { FadeIn } from "@/components/animations/fade-in";

export function CTA() {
  return (
    <section className="px-6 py-24 md:py-32">
      <FadeIn className="mx-auto max-w-6xl">
        <div className="relative isolate overflow-hidden rounded-3xl border border-primary/20 bg-card px-6 py-20 text-center md:px-12 md:py-28">

          {/* Background grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-grid opacity-30 [mask-image:radial-gradient(ellipse_at_center,black,transparent_80%)]"
          />

          {/* Ambient gradient */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,var(--primary),transparent_65%)] opacity-[0.08]"
          />

          {/* Bottom glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-48 left-1/2 -z-10 h-96 w-full max-w-3xl -translate-x-1/2 rounded-full bg-primary/10 blur-[120px]"
          />

          <div className="mx-auto flex size-16 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10 text-primary">
            <ShieldCheck className="size-8" />
          </div>

          <h2 className="mx-auto mt-8 max-w-3xl text-4xl font-semibold leading-tight tracking-tight md:text-6xl">
            Your next release
            <span className="block text-primary">
              deserves confidence.
            </span>
          </h2>

          <p className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-muted-foreground md:text-lg">
            Make informed deployment decisions with
            intelligent risk analysis and actionable
            engineering insights.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dashboard"
              className="group inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
            >
              Explore DeployGuard

              <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transform-none" />
            </Link>

            <Link
              href="#platform"
              className="inline-flex h-12 items-center justify-center gap-2 rounded-lg border bg-background/50 px-6 text-sm font-medium transition-colors hover:bg-accent"
            >
              <GitBranch className="size-4" />

              View demo
            </Link>
          </div>

          <p className="mt-8 font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
            Built for engineering teams
          </p>
        </div>
      </FadeIn>
    </section>
  );
}
