
"use client";

import { useFormStatus } from "react-dom";
import { ArrowRight, LoaderCircle } from "lucide-react";
import { siGithub } from "simple-icons";

import { Button } from "@/components/ui/button";

export function GitHubSignInButton() {
  const { pending } = useFormStatus();

  return (
    <Button
      type="submit"
      variant="outline"
      disabled={pending}
      aria-busy={pending}
      className="h-12 w-full gap-3"
    >
      {pending ? (
        <LoaderCircle className="size-5 animate-spin" />
      ) : (
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d={siGithub.path} />
        </svg>
      )}

      {pending
        ? "Connecting to GitHub..."
        : "Continue with GitHub"}

      {!pending && (
        <ArrowRight className="ml-auto size-4" />
      )}
    </Button>
  );
}
