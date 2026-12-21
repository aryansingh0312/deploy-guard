"use client";

import { Button } from "@/components/ui/button";

export default function AssessmentError({ retry }: { retry: () => void }) {
  return (
    <div role="alert" className="space-y-4 rounded-xl border bg-card p-6">
      <h2 className="font-heading text-xl font-semibold">Couldn’t load risk assessments</h2>
      <Button onClick={() => retry()}>Try again</Button>
    </div>
  );
}
