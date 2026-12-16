"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { connectSelectedRepositories } from "@/actions/repositories";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { initialActionState } from "@/types/action";
import type { RepositoryOption } from "@/types/repository";

interface Props {
  bindingId: string;
  page: number;
  options: RepositoryOption[];
}

export function RepositoryPicker({ bindingId, page, options }: Props) {
  const [selected, setSelected] = useState<string[]>([]);
  const [state, submit, pending] = useActionState(connectSelectedRepositories, initialActionState);
  const available = options.filter((repo) => repo.availability === "available");
  const count = available.filter((repo) => selected.includes(repo.githubId)).length;

  return (
    <form action={submit} className="rounded-xl border bg-card">
      <input type="hidden" name="bindingId" value={bindingId} />
      <input type="hidden" name="page" value={page} />
      <fieldset disabled={pending} className="min-w-0">
        <legend className="w-full p-5 font-heading font-semibold">GitHub repositories</legend>
        {options.map((repo) => {
          const enabled = repo.availability === "available";
          return (
            <label key={repo.githubId} className="flex flex-wrap items-center gap-3 border-t p-4 has-enabled:cursor-pointer hover:bg-muted/30">
              <input type="checkbox" className="size-4 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
                name="repositoryId" value={repo.githubId} disabled={!enabled}
                checked={enabled && selected.includes(repo.githubId)}
                onChange={(event) => setSelected(event.target.checked
                  ? [...selected, repo.githubId] : selected.filter((id) => id !== repo.githubId))} />
              <span className="min-w-0 flex-1">
                <span className="block wrap-anywhere text-sm font-medium">{repo.fullName}</span>
                <span className="block wrap-anywhere font-mono text-xs text-muted-foreground">{repo.defaultBranch}</span>
              </span>
              <Badge variant="outline">{repo.isPrivate ? "Private" : "Public"}</Badge>
              {!enabled && <Badge variant="secondary">
                {repo.availability === "connected" ? "Connected" : "Linked elsewhere"}
              </Badge>}
            </label>
          );
        })}
      </fieldset>
      <div className="space-y-3 border-t p-5">
        {state.status === "error" && <p role="alert" className="text-sm text-destructive">{state.message}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <p aria-live="polite" className="mr-auto text-sm text-muted-foreground">
            {available.length ? count + " selected on this page" : "No more repositories to connect on this page."}
          </p>
          <Link href="/dashboard/repositories" className={buttonVariants({ variant: "outline" })}>
            {available.length ? "Cancel" : "Back to repositories"}
          </Link>
          {available.length > 0 && (
            <Button type="submit" disabled={!count || pending}>
              {pending ? "Connecting…" : "Connect selected"}
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
