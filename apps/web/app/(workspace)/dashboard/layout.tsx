
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Suspense } from "react";

import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { requireUser } from "@/lib/dal/auth";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";

export const metadata: Metadata = {
  title: "Workspace",
  robots: {
    index: false,
    follow: false,
  },
};

async function ProtectedDashboard({
    children,
}: {
    children: ReactNode;
}) {
    const user = await requireUser();
    const workspace = await getCurrentWorkspace();

    return (
        <DashboardShell
            user={{
                id: user.id,
                name: user.name,
                email: user.email,
                image: user.image,
            }}
            workspace={workspace}
        >
            {children}
        </DashboardShell>
    );
}

export default function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<DashboardFallback />}>
      <ProtectedDashboard>
        {children}
      </ProtectedDashboard>
    </Suspense>
  );
}

function DashboardFallback() {
  return (
    <div
      role="status"
      className="flex min-h-dvh items-center justify-center bg-background"
    >
      <div className="flex flex-col items-center gap-4">
        <div className="size-8 motion-safe:animate-spin rounded-full border-2 border-primary/20 border-t-primary" />

        <p className="text-sm text-muted-foreground">
          Verifying your session...
        </p>
      </div>
    </div>
  );
}
