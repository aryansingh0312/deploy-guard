
import { z } from "zod";

export const updateAccountSchema = z.object({
    name: z
        .string()
        .refine(
            (name) => !Array.from(name).some((char) => {
                const code = char.charCodeAt(0);

                return code < 32 || code === 127;
            }),
            "Name contains invalid control characters"
        )
        .transform((name) => name.trim())
        .pipe(
            z.string()
                .min(2, "Name must contain at least 2 characters")
                .max(80, "Name cannot exceed 80 characters")
        ),
});

export type UpdateAccountInput = z.infer<
    typeof updateAccountSchema
>;
