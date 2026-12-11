import type { Metadata } from "next";
import { ModulePlaceholder } from "@/components/dashboard/module-placeholder";

export const metadata: Metadata = {
  title: "Pull requests",
};

export default function Page() {
  return (
    <ModulePlaceholder
      title="Pull requests"
      description="Explore pull requests and code changes."
    />
  );
}
