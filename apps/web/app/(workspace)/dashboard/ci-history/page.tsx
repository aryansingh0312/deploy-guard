import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";

export const metadata: Metadata = {
  title: "CI history",
};

export default function Page() {
  return (
    <ModulePlaceholder
      title="CI history"
      description="Explore historical pipeline activity."
    />
  );
}
