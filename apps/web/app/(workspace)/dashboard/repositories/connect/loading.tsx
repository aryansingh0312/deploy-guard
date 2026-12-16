import { Skeleton } from "@/components/ui/skeleton";

export default function LoadingRepositories() {
  return (
    <div role="status" className="max-w-4xl space-y-4">
      <p className="text-sm text-muted-foreground">Checking repository access with GitHub…</p>
      {[1, 2, 3].map((key) => <Skeleton key={key} className="h-16 w-full" />)}
    </div>
  );
}
