import { siGithub } from "simple-icons";

import {
  GitPullRequest,
  CheckCircle,
  CircleAlert,
} from "lucide-react";

export function GithubVisual() {
  return (
    <div className="w-full rounded-xl border bg-background/60 p-4">
      <div className="flex items-center gap-2">
        <svg
          viewBox="0 0 24 24"
          fill="currentColor"
          className="size-5"
          aria-hidden="true"
        >
          <path d={siGithub.path} />
        </svg>

        <span className="font-mono text-xs">
          payment-service
        </span>
      </div>

      <div className="mt-4 flex items-center gap-2">
        <GitPullRequest className="size-4 text-primary" />

        <span className="text-xs font-medium">
          Pull request #104
        </span>
      </div>

      <div className="mt-4 space-y-3 border-t pt-4">
        <div className="flex items-center gap-2 text-xs text-success">
          <CheckCircle className="size-4" />

          Analysis complete
        </div>

        <div className="flex items-center gap-2 text-xs text-warning">
          <CircleAlert className="size-4" />

          Review required
        </div>
      </div>

      <p className="mt-4 rounded-md bg-muted p-2 text-[11px] text-muted-foreground">
        Example GitHub check result
      </p>
    </div>
  );
}