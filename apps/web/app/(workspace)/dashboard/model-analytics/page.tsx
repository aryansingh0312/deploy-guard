import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";

export const metadata: Metadata = {
  title: "Model analytics",
};

export default function Page() {
  return (
    <ModulePlaceholder
      title="Model analytics"
      description="Monitor prediction model performance."
    />
  );
}
