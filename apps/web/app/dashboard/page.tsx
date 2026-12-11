import Link from "next/link";
import { ShieldCheck, ArrowLeft } from "lucide-react";

export default function DashboardPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-6">
      <div className="max-w-md text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <ShieldCheck className="size-8" />
        </div>

        <h1 className="mt-6 text-4xl font-semibold">
          DeployGuard Workspace
        </h1>

        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          Our release intelligence workspace is
          currently under development.
        </p>

        <Link
          href="/"
          className="mt-8 inline-flex items-center gap-2 rounded-lg border px-5 py-3 text-sm transition-colors hover:bg-accent"
        >
          <ArrowLeft className="size-4" />

          Back to home
        </Link>
      </div>
    </main>
  );
}