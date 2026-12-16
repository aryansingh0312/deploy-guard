import { LogOut } from "lucide-react";
import { logout } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/formatters";
import type { AccountProfile } from "@/types/account";

export function AccountInformation({
  accounts,
  createdAt,
}: Pick<AccountProfile, "accounts" | "createdAt">) {
  const providers = Array.from(new Set(accounts.map(({ provider }) =>
    provider === "github" ? "GitHub" : provider
  )));

  return (
    <section className="divide-y rounded-xl border bg-card">
      <div className="space-y-4 p-6">
        <h2 className="font-heading text-lg font-semibold">Account details</h2>
        <dl className="space-y-3 text-sm">
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-muted-foreground">Sign-in provider</dt>
            <dd>{providers.join(", ") || "No linked providers"}</dd>
          </div>
          <div className="flex flex-wrap justify-between gap-2">
            <dt className="text-muted-foreground">Account created</dt>
            <dd><time dateTime={createdAt.toISOString()}>{formatDateTime(createdAt)}</time></dd>
          </div>
        </dl>
      </div>
      <form action={logout} className="flex flex-wrap items-center justify-between gap-3 p-6">
        <p className="text-sm text-muted-foreground">End your current session.</p>
        <Button type="submit" variant="outline">
          <LogOut aria-hidden="true" /> Sign out
        </Button>
      </form>
    </section>
  );
}
