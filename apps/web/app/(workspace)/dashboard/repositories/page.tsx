import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";

export const metadata: Metadata = {
  title: "Repositories",
};

export default function Page() {
  return (
    <ModulePlaceholder
      title="Repositories"
      description="Manage connected GitHub repositories."
    />
  );
}
