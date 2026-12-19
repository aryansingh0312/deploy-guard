"use client";

import { useActionState } from "react";
import { syncConnectedRepository } from "@/actions/repositories";
import { Button } from "@/components/ui/button";
import { initialActionState } from "@/types/action";

export function SyncButton({ id }: { id: string }) {
  const [state, action, pending] = useActionState(syncConnectedRepository, initialActionState);
  return (
    <form action={action} className="mt-4 space-y-2">
      <input type="hidden" name="repositoryId" value={id} />
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Syncing…" : "Sync repository"}
      </Button>
      <p className="text-xs text-muted-foreground">Up to 20 recently updated PRs and 100 recent CI runs per sync.</p>
      <p role="status" className={state.status === "error" ? "text-xs text-destructive" : "text-xs"}>
        {pending ? "Fetching GitHub history…" : state.message}
      </p>
    </form>
  );
}
