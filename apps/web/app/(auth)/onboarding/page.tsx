
import type { Metadata } from "next";

import { Suspense } from "react";
import { redirect } from "next/navigation";

import {
    Layers,
    GitBranch,
    Activity,
    ShieldCheck,
    Lock,
    LoaderCircle,
} from "lucide-react";

import { Logo } from "@/components/shared/logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";

import {
    CreateWorkspaceButton,
} from "@/components/onboarding/create-workspace-button";

import {
    getPersonalWorkspace,
} from "@/lib/dal/workspaces";

import {
    createPersonalWorkspace,
} from "@/actions/workspace";

export const metadata: Metadata = {
    title: "Workspace setup",
    robots: {
        index: false,
        follow: false,
    },
};

const features = [
    {
        icon: GitBranch,
        title: "Connect your repositories",
    },
    {
        icon: Activity,
        title: "Monitor CI pipeline health",
    },
    {
        icon: ShieldCheck,
        title: "Identify deployment risks",
    },
];

async function OnboardingContent() {
    const workspace = await getPersonalWorkspace();

    if (workspace) {
        redirect("/dashboard");
    }

    return (
        <main className="relative flex min-h-dvh flex-col overflow-hidden bg-background">

            <div className="pointer-events-none absolute inset-0 bg-grid opacity-30" />

            <div className="pointer-events-none absolute left-1/2 top-1/3 size-96 -translate-x-1/2 rounded-full bg-primary/5 blur-[120px]" />

            <header className="relative z-10 flex items-center justify-between px-6 py-5">
                <Logo />
                <ThemeToggle />
            </header>

            <div className="relative z-10 flex flex-1 items-center justify-center px-4 py-12">

                <div className="w-full max-w-md rounded-3xl border bg-card p-8 shadow-xl sm:p-10">

                    <div className="mb-6 flex size-14 items-center justify-center rounded-2xl border border-primary/20 bg-primary/10">
                        <Layers className="size-7 text-primary" />
                    </div>

                    <p className="mb-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
                        Workspace setup
                    </p>

                    <h1 className="font-heading text-3xl font-semibold tracking-tight">
                        Your engineering workspace starts here.
                    </h1>

                    <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
                        Create your personal workspace to
                        monitor CI pipelines, investigate
                        risks and ship with confidence.
                    </p>

                    <div className="my-7 space-y-4 border-y py-6">
                        {features.map((feature) => (
                            <div
                                key={feature.title}
                                className="flex items-center gap-3"
                            >
                                <feature.icon className="size-4 text-primary" />

                                <span className="text-sm">
                                    {feature.title}
                                </span>
                            </div>
                        ))}
                    </div>

                    <form action={createPersonalWorkspace}>
                        <CreateWorkspaceButton />
                    </form>

                    <div className="mt-5 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                        <Lock className="size-3" />
                        Your workspace is private by default.
                    </div>

                </div>
            </div>

            <footer className="relative py-6 text-center text-xs text-muted-foreground">
                DeployGuard · Ship with confidence
            </footer>
        </main>
    );
}

function OnboardingLoading() {
    return (
        <div className="flex min-h-dvh items-center justify-center gap-3 text-sm text-muted-foreground">
            <LoaderCircle className="size-5 animate-spin" />
            Checking your workspace...
        </div>
    );
}

export default function OnboardingPage() {
    return (
        <Suspense fallback={<OnboardingLoading />}>
            <OnboardingContent />
        </Suspense>
    );
}
