"use client";

import { useActionState } from "react";
import { checkDependencyPaths } from "@/actions/dependencies";
import { Button } from "@/components/ui/button";

export function DependencyPaths({ snapshotId }: { snapshotId: string }) {
  const [result, submit, pending] = useActionState(
    async () => checkDependencyPaths(snapshotId), null,
  );
  return (
    <form action={submit} className="space-y-2 text-sm">
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Checking…" : "Check paths on GitHub"}
      </Button>
      <div role="status" className="text-muted-foreground">
        {pending ? "Checking the original PR revision…" : result && (
          result.status === "unavailable" ?
            "Could not verify this PR revision. Check repository access and sync status. The PR may have changed." :
            <>
              <p>GitHub check for the same revision. The original assessment stays unchanged.</p>
              {result.status === "partial" && <p>Partial file list. Other changes may be missing.</p>}
              {result.truncated && <p>Showing the first 50 matching paths.</p>}
              {!result.paths.length && <p>No recognized dependency paths in the files checked.</p>}
            </>
        )}
      </div>
      {!pending && result && result.status !== "unavailable" && (
        <ul className="divide-y">
          {result.paths.map(({ path, kind, change }, index) => (
            <li key={index} className="flex flex-wrap gap-2 py-2">
              <span>{kind} · {change}</span>
              <code className="break-all"><bdi>{JSON.stringify(path)}</bdi></code>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
