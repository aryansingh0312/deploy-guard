"use client";

import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

export function StartButton({ retry }: { retry: boolean }) {
  const { pending } = useFormStatus();
  return <Button type="submit" disabled={pending} aria-live="polite">
    {pending ? "Collecting evidence…" : retry ? "Retry investigation" : "Start investigation"}
  </Button>;
}

export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <Button disabled={pending} onClick={() => start(() => router.refresh())}>
    {pending ? "Checking…" : "Check progress"}
  </Button>;
}
