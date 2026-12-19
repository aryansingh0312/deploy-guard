"use client";

import { useFormStatus } from "react-dom";
import { useActionState } from "react";
import { checkGitHubAccess } from "@/actions/github";
import { initialActionState } from "@/types/action";
import { Button } from "@/components/ui/button";

export function CheckGitHubAccess() {
  const [state, submit, pending] = useActionState(checkGitHubAccess, initialActionState);
  return (
    <form action={submit} className="flex flex-wrap items-center gap-3">
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? "Checking…" : "Check GitHub access"}
      </Button>
      <span role="status" className={state.status === "error" ? "text-sm text-destructive" : "text-sm"}>
        {!pending && state.message}
      </span>
    </form>
  );
}

export function ConnectGitHubButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={disabled || pending} aria-describedby="github-availability">
      {pending ? "Opening GitHub…" : "Connect GitHub"}
    </Button>
  );
}
