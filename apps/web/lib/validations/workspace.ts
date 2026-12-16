
import { z } from "zod";

export const updateWorkspaceSchema = z.object({
    name: z
        .string()
        .trim()
        .min(3, "Workspace name must contain at least 3 characters")
        .max(60, "Workspace name cannot exceed 60 characters"),
});

export type UpdateWorkspaceInput = z.infer<
    typeof updateWorkspaceSchema
>;
