import "server-only";

import { analyzeFailure } from "@/lib/ci/failure-analysis";
import { collectInvestigationWithLogs } from "@/lib/dal/investigations";

export async function investigateFailure(input: unknown) {
  const collected = await collectInvestigationWithLogs(input);
  if (collected.status !== "limited") return collected;
  return { ...collected, report: analyzeFailure(collected) };
}
