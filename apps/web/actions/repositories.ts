"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentWorkspace } from "@/lib/dal/workspaces";
import { isAppError } from "@/lib/errors";
import { connectRepositories } from "@/lib/services/repository-connection.service";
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
