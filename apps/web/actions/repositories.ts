"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { isAppError } from "@/lib/errors";
import { connectRepositories } from "@/lib/services/repository-connection.service";
import { syncRepository } from "@/lib/services/repository-sync.service";
import { retryWebhook } from "@/lib/services/webhook-recovery";
import type { ActionState } from "@/types/action";

export async function connectSelectedRepositories(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const workspace = await getCurrentWorkspace();
  try {
    await connectRepositories(workspace.id, form);
  } catch (error) {
    return {
      status: "error",
      message: isAppError(error) ? error.message : "Could not verify GitHub access. Try again later.",
    };
  }
  revalidatePath("/dashboard", "layout");
  redirect("/dashboard/repositories");
}

export async function syncConnectedRepository(_previous: ActionState, form: FormData): Promise<ActionState> {
  const workspace = await getCurrentWorkspace();
  try {
    return await syncRepository(workspace.id, form.get("repositoryId"));
  } catch (error) {
    return { status: "error", message: isAppError(error) ? error.message : "Unable to save history. Try again." };
  } finally {
    // A failed transaction can still leave a durable failure receipt.
    revalidatePath("/dashboard", "layout");
  }
}

export async function retryFailedWebhook(_previous: ActionState, form: FormData): Promise<ActionState> {
  const workspace = await getCurrentWorkspace();
  try {
    await retryWebhook(workspace.id, form.get("deliveryId"));
  } catch (error) {
    return { status: "error", message: isAppError(error) ? error.message : "Unable to queue this update. Try again." };
  }
  revalidatePath("/dashboard/repositories");
  return { status: "success", message: "Retry queued. Refresh after the worker processes it." };
}
