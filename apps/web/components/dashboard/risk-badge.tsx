import { cn } from "@/lib/utils";
import type { RiskLevel } from "@/types/deployment";

interface RiskBadgeProps {
  level: RiskLevel;
  className?: string;
}

const styles: Record<RiskLevel, string> = {
  low: "border-success/20 bg-success/10 text-success",
  medium: "border-warning/20 bg-warning/10 text-warning",
  high: "border-danger/20 bg-danger/10 text-danger",
};

export function RiskBadge({
  level,
  className,
}: RiskBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium capitalize",
        styles[level],
        className
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />

      {level} risk
    </span>
  );
}