import { ShieldCheck, ArrowUpRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/shared/theme-toggle";

export default function Home() {
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-background px-6">

      {/* Background grid */}
      <div className="pointer-events-none absolute inset-0 bg-grid opacity-30" />

      {/* Ambient glow */}
      <div className="pointer-events-none absolute left-1/2 top-0 size-96 -translate-x-1/2 rounded-full bg-primary/10 blur-[120px]" />

      {/* Theme switch */}
      <div className="absolute right-6 top-6">
        <ThemeToggle />
      </div>

      {/* Main content */}
      <section className="relative z-10 flex max-w-2xl flex-col items-center text-center">

        <div className="mb-6 flex size-16 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10">
          <ShieldCheck className="size-8 text-primary" />
        </div>

        <div className="mb-5 rounded-full border bg-card px-4 py-1.5 text-xs text-muted-foreground">
          AI-Powered Deployment Intelligence
        </div>

        <h1 className="text-gradient text-5xl font-semibold tracking-tight sm:text-7xl">
          DeployGuard
        </h1>

        <p className="mt-6 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg">
          Predict deployment risks, uncover potential failures,
          and ship software with confidence.
        </p>

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button size="lg">
            Get started
            <ArrowUpRight className="size-4" />
          </Button>

          <Button size="lg" variant="outline">
            Explore platform
          </Button>
        </div>

        <div className="mt-12 flex flex-wrap justify-center gap-6 text-sm">

          <span className="flex items-center gap-2 text-success">
            <span className="size-2 rounded-full bg-success" />
            Low risk
          </span>

          <span className="flex items-center gap-2 text-warning">
            <span className="size-2 rounded-full bg-warning" />
            Medium risk
          </span>

          <span className="flex items-center gap-2 text-danger">
            <span className="size-2 rounded-full bg-danger" />
            High risk
          </span>

        </div>
      </section>
    </main>
  );
}