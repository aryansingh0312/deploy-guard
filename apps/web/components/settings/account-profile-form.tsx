"use client";

import { useActionState, useState } from "react";
import { updateAccount } from "@/actions/account";
import { Button } from "@/components/ui/button";
import { initialActionState, type ActionState } from "@/types/action";
import type { AccountProfile } from "@/types/account";

export function AccountProfileForm({
  name,
  email,
}: Pick<AccountProfile, "name" | "email">) {
  const [draft, setDraft] = useState(name ?? "");
  const [edited, setEdited] = useState(false);
  async function saveProfile(previous: ActionState, data: FormData) {
    const result = await updateAccount(previous, data);
    if (result.status === "success") setDraft(draft.trim());
    setEdited(false);
    return result;
  }

  const [state, submit, pending] = useActionState(saveProfile, initialActionState);

  const showFeedback = !pending && !edited;
  const error = showFeedback ? state.fieldErrors?.name?.[0] : undefined;

  return (
    <form action={submit}>
      <div className="space-y-6 p-6">
        <div className="max-w-md space-y-2">
          <label htmlFor="account-name" className="block text-sm font-medium">
            Display name
          </label>
          <input
            id="account-name"
            name="name"
            autoComplete="name"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setEdited(true);
            }}
            minLength={2}
            maxLength={80}
            required
            readOnly={pending}
            aria-invalid={Boolean(error)}
            aria-describedby="account-name-help"
            className="h-10 w-full rounded-lg border bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          />
          <p id="account-name-help" aria-live="polite" className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
            {error ?? "Use 2 to 80 characters."}
          </p>
        </div>
        <div className="max-w-md space-y-2">
          <label htmlFor="account-email" className="block text-sm font-medium">
            Email (read-only)
          </label>
          <input
            id="account-email"
            readOnly
            value={email ?? ""}
            placeholder="No email available"
            className="h-10 w-full rounded-lg border bg-muted/30 px-3 text-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
          />
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/10 px-6 py-4">
        <p role="status" className={state.status === "error" ? "text-sm text-destructive" : "text-sm"}>
          {showFeedback && !error && state.message}
        </p>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
