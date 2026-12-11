import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";

export const metadata: Metadata = {
  title: "Risk assessments",
};

export default function Page() {
  return (
    <ModulePlaceholder
      title="Risk assessments"
      description="Review deployment risk reports."
    />
  );
}
