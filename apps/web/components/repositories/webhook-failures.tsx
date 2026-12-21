"use client";

import { useActionState } from "react";
import { retryFailedWebhook } from "@/actions/repositories";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/formatters";
import type { getWebhookFailures } from "@/lib/services/webhook-recovery";
import { initialActionState } from "@/types/action";

type Failures = Awaited<ReturnType<typeof getWebhookFailures>>;

export function WebhookFailures({ failures }: { failures: Failures }) {
  const [state, action, pending] = useActionState(retryFailedWebhook, initialActionState);
  if (!failures.length && !state.message) return null;
  return (
    <section aria-label="Webhook recovery" className="rounded-xl border bg-card p-5">
      {failures.length > 0 && (
        <>
          <h2 className="font-heading font-semibold">Failed GitHub updates</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Showing up to 10 failures. Each retry fetches the current state from GitHub.
          </p>
          <ul className="mt-3 divide-y">
            {failures.map(item => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 space-y-1 text-sm">
                  <p className="wrap-anywhere font-medium">{item.name} · {item.event}</p>
                  <p>{item.reason}</p>
                  <p className="text-xs text-muted-foreground">
                    <time dateTime={item.failedAt.toISOString()}>{formatDateTime(item.failedAt)}</time>
                    {" · "}{!item.linked ? "Check installation access" :
                      !item.remaining ? "Retry limit reached" :
                      item.retryAt ? "Retry after " + item.retryAt.toUTCString() :
                      item.remaining === 1 ? "1 retry left" : item.remaining + " retries left"}
                  </p>
                </div>
                {item.canRetry && (
                  <form action={action}>
                    <Button type="submit" name="deliveryId" value={item.id} variant="outline"
                      aria-label={"Retry " + item.event + " for " + item.name} disabled={pending}>
                      Retry update
                    </Button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <p role="status" className={state.status === "error" ? "text-sm text-destructive" : "text-sm"}>
        {pending ? "Queuing retry…" : state.message}
      </p>
    </section>
  );
}
