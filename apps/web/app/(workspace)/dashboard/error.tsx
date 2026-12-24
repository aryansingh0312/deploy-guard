"use client";

import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";

export default function DashboardError({ retry }: { retry: () => void }) {
  return (
    <section role="alert" className="space-y-4 rounded-xl border bg-card p-5">
      <h1 className="font-heading text-xl font-semibold">Couldn’t load this dashboard page</h1>
      <p className="text-sm text-muted-foreground">
        Try again. If this keeps happening, check your connection and workspace access.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Link className={buttonVariants({ variant: "outline" })} href="/dashboard">Dashboard overview</Link>
      </div>
    </section>
  );
}
