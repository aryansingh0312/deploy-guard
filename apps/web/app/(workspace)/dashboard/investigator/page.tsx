import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";

export const metadata: Metadata = {
  title: "AI investigator",
};

export default function Page() {
  return (
    <ModulePlaceholder
      title="AI investigator"
      description="Investigate release risks using AI."
    />
  );
}
