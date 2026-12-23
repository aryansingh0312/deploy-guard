"use client";

import { Button } from "@/components/ui/button";

export default function InvestigationError({ retry }: { retry: () => void }) {
  return <div role="alert" className="space-y-4 rounded-xl border bg-card p-6">
    <p>We couldn’t load this investigation. Check your access or try again.</p>
    <Button onClick={() => retry()}>Try again</Button>
  </div>;
}
