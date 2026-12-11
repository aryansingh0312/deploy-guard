import { Construction } from "lucide-react";

import { PageHeader } from "./page-header";

interface ModulePlaceholderProps {
  title: string;
  description: string;
}

export function ModulePlaceholder({
  title,
  description,
}: ModulePlaceholderProps) {
  return (
    <div className="space-y-8">
      <PageHeader
        title={title}
        description={description}
      />

      <div className="flex min-h-[400px] flex-col items-center justify-center rounded-2xl border border-dashed bg-card p-8 text-center">
        <div className="flex size-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Construction className="size-8" />
        </div>

        <h2 className="mt-6 text-xl font-semibold">
          Module under development
        </h2>

        <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted-foreground">
          This module will be connected to real
          application services in the upcoming
          development phases.
        </p>
      </div>
    </div>
  );
}