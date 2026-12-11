import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

interface LogoProps {
  className?: string;
  showText?: boolean;
}

export function Logo({
  className,
  showText = true,
}: LogoProps) {
  return (
    <Link
      href="/"
      aria-label="DeployGuard home"
      className={cn(
        "inline-flex items-center gap-2.5",
        className
      )}
    >
      <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <ShieldCheck className="size-5" />
      </div>

      {showText && (
        <span className="font-heading text-xl font-bold tracking-tight">
          Deploy
          <span className="text-primary">Guard</span>
        </span>
      )}
    </Link>
  );
}