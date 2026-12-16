
"use server";

import { revalidatePath } from "next/cache";

import { requireUser } from "@/lib/dal/auth";
import { isAppError } from "@/lib/errors";

import {
    updateAccountSchema,
} from "@/lib/validations/account";

import {
    updateAccountProfile,
} from "@/lib/services/account.service";

import type { ActionState } from "@/types/action";

export async function updateAccount(
    _previousState: ActionState,
    formData: FormData
): Promise<ActionState> {
    await requireUser();

    const parsed = updateAccountSchema.safeParse({
        name: formData.get("name"),
    });

    if (!parsed.success) {
        return {
            status: "error",
            message: "Please check your input.",
            fieldErrors: parsed.error.flatten().fieldErrors,
        };
    }

    try {
        await updateAccountProfile(parsed.data);
    } catch (error) {
        if (isAppError(error)) {
            return {
                status: "error",
                message: error.message,
            };
        }

        console.error("Account update failed:", error);

        return {
            status: "error",
            message: "Unable to update your profile.",
        };
    }

    revalidatePath("/dashboard", "layout");
    revalidatePath("/", "layout");

    return {
        status: "success",
        message: "Your profile has been updated.",
    };
}
