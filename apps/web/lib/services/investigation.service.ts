import "server-only";

import { explainFailure, type InvestigationProvider } from "./investigation-provider";
import { collectInvestigationWithLogs } from "@/lib/dal/investigations";

export async function investigateFailure(input: unknown, provider?: InvestigationProvider) {
  const collected = await collectInvestigationWithLogs(input);
  if (collected.status !== "limited") return collected;
  return { ...collected, ...await explainFailure(collected, provider) };
}
