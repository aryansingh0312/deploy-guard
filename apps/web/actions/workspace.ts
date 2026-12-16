
"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/dal/auth";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";

import {
    ensurePersonalWorkspace,
} from "@/lib/services/workspace.service";

import {
    updateWorkspaceProfile,
} from "@/lib/services/workspace-settings.service";

import {
    updateWorkspaceSchema,
} from "@/lib/validations/workspace";

import { isAppError } from "@/lib/errors";

import type { ActionState } from "@/types/action";

export async function createPersonalWorkspace() {
    const user = await requireUser();

    await ensurePersonalWorkspace({
        id: user.id,
        name: user.name,
    });

    revalidatePath("/dashboard", "layout");

    redirect("/dashboard");
}

export async function updateWorkspace(
    _previousState: ActionState,
    formData: FormData
): Promise<ActionState> {
    const workspace = await getCurrentWorkspace();

    const parsed = updateWorkspaceSchema.safeParse({
        name: formData.get("name"),
    });

    if (!parsed.success) {
        return {
            status: "error",
            message: "Please check your input.",
            fieldErrors:
                parsed.error.flatten().fieldErrors,
        };
    }

    try {
        await updateWorkspaceProfile(
            workspace.id,
            parsed.data
        );
    } catch (error) {
        if (isAppError(error)) {
            return {
                status: "error",
                message: error.message,
            };
        }

        console.error(
            "Failed to update workspace:",
            error
        );

        return {
            status: "error",
            message: "Unable to update workspace. Please try again.",
        };
    }

    revalidatePath("/dashboard", "layout");

    return {
        status: "success",
        message: "Workspace updated successfully.",
    };
}
