
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

interface FeatureCardProps {
  title: string;
  description: string;
  icon: LucideIcon;
  children: ReactNode;
  className?: string;
}

export function FeatureCard({
  title,
  description,
  icon: Icon,
  children,
  className,
}: FeatureCardProps) {
  return (
    <article
      className={cn(
        "group relative flex min-h-[340px] flex-col overflow-hidden rounded-2xl border bg-card p-6 transition-colors duration-300 hover:border-primary/30",
        className
      )}
    >
      {/* Decorative hover glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-primary/5 opacity-0 blur-[80px] transition-opacity duration-500 group-hover:opacity-100"
      />

      {/* Feature heading */}
      <div className="relative">
        <div className="flex size-11 items-center justify-center rounded-xl border border-primary/15 bg-primary/5 text-primary">
          <Icon className="size-5" />
        </div>

        <h3 className="mt-5 text-xl font-semibold">
          {title}
        </h3>

        <p className="mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
          {description}
        </p>
      </div>

      {/* Custom technical visualization */}
      <div className="relative mt-6 flex flex-1 items-center justify-center">
        {children}
      </div>
    </article>
  );
}
