
import type { Metadata } from "next";
import Link from "next/link";
import {
    ArrowLeft,
    Lock,
    ShieldCheck,
} from "lucide-react";

import { signIn } from "@/auth";
import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { GitHubSignInButton } from "@/components/auth/github-sign-in-button";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/dal/auth";

export const metadata: Metadata = {
    title: "Sign in",
    robots: {
        index: false,
        follow: false,
    },
};

export default function LoginContent() {
    return (
        <main className="relative flex min-h-dvh flex-col overflow-hidden">

            {/* Background grid */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-grid opacity-30"
            />

            {/* Ambient glow */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 size-96 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-[120px]"
            />

            {/* Header */}
            <header className="relative z-10 flex items-center justify-between px-6 py-5 md:px-10">
                <Logo />
                <ThemeToggle />
            </header>

            {/* Login section */}
            <section className="relative z-10 flex flex-1 items-center justify-center px-4 py-12">

                <div className="w-full max-w-md">

                    <Link
                        href="/"
                        className="mb-6 inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
                    >
                        <ArrowLeft className="size-4" />
                        Back to home
                    </Link>

                    <div className="rounded-3xl border bg-card p-8 shadow-xl sm:p-10">

                        {/* Card heading */}
                        <div className="mb-8 flex flex-col items-center text-center">

                            <div className="mb-6 flex size-14 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10">
                                <ShieldCheck className="size-7 text-primary" />
                            </div>

                            <h1 className="font-heading text-3xl font-semibold tracking-tight">
                                Welcome to DeployGuard
                            </h1>

                            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                                Your next release starts here.
                                Sign in to your engineering workspace.
                            </p>

                        </div>

                        {/* GitHub authentication */}
                        <form
                            action={async () => {
                                "use server";

                                await signIn("github", {
                                    redirectTo: "/dashboard",
                                });
                            }}
                        >
                            <GitHubSignInButton />
                        </form>

                        {/* Security information */}
                        <div className="mt-8 border-t pt-6">
                            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                                <Lock className="size-3.5 text-primary" />
                                Secure authentication through GitHub
                            </div>
                        </div>

                    </div>
                </div>
            </section>

            {/* Footer */}
            <footer className="relative z-10 px-4 py-6 text-center text-xs text-muted-foreground">
                DeployGuard — Release intelligence for engineering teams.
            </footer>

        </main>
    );
}

async function LoginGate() {
  const user = await getCurrentUser();

  if (user?.id) {
    redirect("/dashboard");
  }

  return <LoginContent />;
}

export  function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center">
          <div className="size-8 animate-spin rounded-full border-2 border-primary/20 border-t-primary" />
        </div>
      }
    >
      <LoginGate />
    </Suspense>
  );
}
