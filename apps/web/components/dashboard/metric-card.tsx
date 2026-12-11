import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon: LucideIcon;
  valueClassName?: string;
}

export function MetricCard({
  title,
  value,
  description,
  icon: Icon,
  valueClassName,
}: MetricCardProps) {
  return (
    <div className="rounded-xl border bg-card p-4 transition-colors hover:border-primary/30">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          {title}
        </span>

        <Icon className="size-4 text-muted-foreground" />
      </div>

      <div
        className={cn(
          "mt-3 font-heading text-3xl font-semibold tracking-tight tabular-nums",
          valueClassName
        )}
      >
        {value}
      </div>

      {description && (
        <p className="mt-1 text-xs text-muted-foreground">
          {description}
        </p>
      )}
    </div>
  );
}