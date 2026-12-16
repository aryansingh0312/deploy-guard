
"use client";

import { useActionState } from "react";

import {
    LoaderCircle,
    CheckCircle2,
    AlertCircle,
    Lock,
} from "lucide-react";

import { Button } from "@/components/ui/button";

import { updateWorkspace } from "@/actions/workspace";

import { initialActionState } from "@/types/action";

import type {
    WorkspaceSummary,
} from "@/types/workspace";

interface WorkspaceProfileFormProps {
    workspace: WorkspaceSummary;
    canEdit: boolean;
}

export function WorkspaceProfileForm({
    workspace,
    canEdit,
}: WorkspaceProfileFormProps) {
    const [state, formAction, pending] =
        useActionState(
            updateWorkspace,
            initialActionState
        );

    const nameError = state.fieldErrors?.name?.[0];

    return (
        <section className="overflow-hidden rounded-xl border bg-card">

            <div className="border-b p-6">
                <h2 className="font-heading text-lg font-semibold">
                    Workspace profile
                </h2>

                <p className="mt-1 text-sm text-muted-foreground">
                    Manage your workspace identity and display name.
                </p>
            </div>

            <form action={formAction}>
                <div className="space-y-6 p-6">

                    <div className="space-y-2">
                        <label
                            htmlFor="workspace-name"
                            className="text-sm font-medium"
                        >
                            Workspace name
                        </label>

                        <input
                            id="workspace-name"
                            name="name"
                            defaultValue={workspace.name}
                            minLength={3}
                            maxLength={60}
                            required
                            disabled={!canEdit || pending}
                            aria-invalid={Boolean(nameError)}
                            aria-describedby={
                                nameError
                                    ? "workspace-name-error"
                                    : undefined
                            }
                            className="h-10 w-full max-w-md rounded-lg border bg-background px-3 text-sm outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:opacity-50"
                        />

                        {nameError ? (
                            <p
                                id="workspace-name-error"
                                className="text-xs text-destructive"
                            >
                                {nameError}
                            </p>
                        ) : (
                            <p className="text-xs text-muted-foreground">
                                This name appears throughout your workspace.
                            </p>
                        )}
                    </div>

                    <div className="space-y-2">
                        <label
                            htmlFor="workspace-slug"
                            className="text-sm font-medium"
                        >
                            Workspace slug
                        </label>

                        <div className="relative max-w-md">
                            <input
                                id="workspace-slug"
                                value={workspace.slug}
                                readOnly
                                className="h-10 w-full rounded-lg border bg-muted/30 px-3 pr-10 font-mono text-xs text-muted-foreground"
                            />

                            <Lock className="absolute right-3 top-3 size-4 text-muted-foreground" />
                        </div>

                        <p className="text-xs text-muted-foreground">
                            Your workspace identifier cannot be changed here.
                        </p>
                    </div>

                    {state.status !== "idle" && (
                        <div
                            role="status"
                            className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${
                                state.status === "success"
                                    ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                                    : "border-destructive/20 bg-destructive/10 text-destructive"
                            }`}
                        >
                            {state.status === "success" ? (
                                <CheckCircle2 className="size-4 shrink-0" />
                            ) : (
                                <AlertCircle className="size-4 shrink-0" />
                            )}

                            {state.message}
                        </div>
                    )}

                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/10 px-6 py-4">
                    <p className="text-xs text-muted-foreground">
                        {canEdit
                            ? "Changes apply to your entire workspace."
                            : "You do not have permission to edit this workspace."}
                    </p>

                    <Button
                        type="submit"
                        disabled={!canEdit || pending}
                    >
                        {pending && (
                            <LoaderCircle className="mr-2 size-4 animate-spin" />
                        )}

                        {pending
                            ? "Saving..."
                            : "Save changes"}
                    </Button>
                </div>
            </form>
        </section>
    );
}
