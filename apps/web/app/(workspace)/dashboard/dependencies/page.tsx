import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";

export const metadata: Metadata = {
  title: "Dependencies",
};

export default function Page() {
  return (
    <ModulePlaceholder
      title="Dependencies"
      description="Understand service relationships."
    />
  );
}
