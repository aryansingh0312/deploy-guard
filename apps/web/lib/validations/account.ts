
import { z } from "zod";

export const updateAccountSchema = z.object({
    name: z
        .string()
        .trim()
        .min(2, "Name must contain at least 2 characters")
        .max(80, "Name cannot exceed 80 characters")
        .refine(
            (name) => !/[\u0000-\u001F\u007F]/u.test(name),
            "Name contains invalid control characters"
        ),
});

export type UpdateAccountInput = z.infer<
    typeof updateAccountSchema
>;
