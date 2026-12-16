
"use client";

import { useFormStatus } from "react-dom";
import {
    ArrowRight,
    LoaderCircle,
} from "lucide-react";

import { Button } from "@/components/ui/button";

export function CreateWorkspaceButton() {
    const { pending } = useFormStatus();

    return (
        <Button
            type="submit"
            disabled={pending}
            size="lg"
            className="w-full gap-2"
        >
            {pending ? (
                <>
                    <LoaderCircle className="size-4 animate-spin" />
                    Creating workspace...
                </>
            ) : (
                <>
                    Create my workspace
                    <ArrowRight className="size-4" />
                </>
            )}
        </Button>
    );
}
