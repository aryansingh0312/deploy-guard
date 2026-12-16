import type { Metadata } from "next";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AccountProfileForm } from "@/components/settings/account-profile-form";
import { AccountInformation } from "@/components/settings/account-information";
import { getAccountProfile } from "@/lib/dal/account";

export const metadata: Metadata = { title: "Account settings" };

export default async function AccountPage() {
  const profile = await getAccountProfile();

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center gap-4 border-b p-6">
          <Avatar size="lg">
            <AvatarImage src={profile.image ?? undefined} alt="" />
            <AvatarFallback>
              {Array.from(profile.name ?? "")[0]?.toUpperCase() ?? "U"}
            </AvatarFallback>
          </Avatar>
          <div>
            <h2 className="font-heading text-lg font-semibold">Personal profile</h2>
            <p className="text-sm text-muted-foreground">
              Your display name appears across DeployGuard.
            </p>
          </div>
        </div>
        <AccountProfileForm
          key={profile.id}
          name={profile.name}
          email={profile.email}
        />
      </section>
      <AccountInformation accounts={profile.accounts} createdAt={profile.createdAt} />
    </div>
  );
}
