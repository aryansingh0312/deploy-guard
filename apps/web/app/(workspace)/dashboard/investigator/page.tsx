import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/dashboard/page-header";
import { Investigation, type Props } from "./investigation";

export const metadata = { title: "Failure investigator" };

export default function InvestigatorPage(props: Props) {
  return <div className="mx-auto max-w-4xl space-y-5">
    <Link href="/dashboard/ci-history" className="text-sm text-primary hover:underline">← CI History</Link>
    <PageHeader title="Failure investigator" description="Review evidence from one GitHub Actions attempt." />
    <Suspense fallback={<p role="status">Checking for a saved investigation…</p>}>
      <Investigation searchParams={props.searchParams} />
    </Suspense>
  </div>;
}
