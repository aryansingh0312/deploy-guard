import "server-only";
import { z } from "zod";
import { pilotCases, syntheticEvidence } from "./gemini-pilot";
import { explainFailure, highlightCategories, type InvestigationProvider } from "./investigation-provider";

const scenarios = [
  { id: "compile-test", signals: ["typescript_error", "failed_tests"], expected: "typescript_error" },
  { id: "install-compile", signals: ["typescript_error", "dependency_resolution"], expected: "dependency_resolution" },
  { id: "install-test", signals: ["failed_tests", "dependency_resolution"], expected: "dependency_resolution" },
  { id: "three-stages", signals: ["failed_tests", "dependency_resolution", "typescript_error"], expected: "dependency_resolution" },
  { id: "permissions-test", signals: ["permission_denied", "failed_tests"], expected: "abstain" },
  { id: "install-permissions", signals: ["dependency_resolution", "permission_denied"], expected: "abstain" },
  { id: "timeout-compile", signals: ["typescript_error"], timeout: true, expected: "abstain" },
  { id: "partial-log", signals: ["failed_tests", "typescript_error"], partial: true, expected: "abstain" },
] as const;

const projected = z.object({
  findings: z.array(z.object({ category: z.enum(highlightCategories), evidenceIds: z.array(z.string()) })).min(2),
  limitations: z.array(z.string()),
});

// Input is the same alias-only projection a provider receives, without labels.
export function offlineSelection(context: string, method: "first" | "rule") {
  const { findings, limitations } = projected.parse(JSON.parse(context));
  if (method === "first") return findings[0];
  if (limitations.length || findings.some(f => f.category === "timeout" || f.category === "permission_denied")) {
    return null;
  }
  const job = findings[0].evidenceIds[0];
  if (!job || findings.some(f => f.evidenceIds[0] !== job)) return null;
  for (const category of ["dependency_resolution", "typescript_error", "failed_tests"]) {
    const match = findings.find(f => f.category === category);
    if (match) return match;
  }
  return null;
}

async function decide(provider: InvestigationProvider, evidence: ReturnType<typeof syntheticEvidence>,
  order: "original" | "reversed") {
  const { assistance } = await explainFailure(evidence, provider, order);
  if (assistance.status === "validated") return assistance.highlights[0].category;
  if (assistance.reason === "abstained") return "abstain";
  throw new Error("Evaluation failed: " + assistance.reason);
}

// Recorded first choices from O14, commit 5d4b04bc. Keep the original
// signal order alongside each observation to prevent accidental relabeling.
export async function compareRecordedPilot(rule: InvestigationProvider) {
  const recorded = new Map([
    ["typescript_error,failed_tests", "typescript_error"],
    ["failed_tests,typescript_error", "failed_tests"],
    ["typescript_error,dependency_resolution", "typescript_error"],
    ["permission_denied,failed_tests", "permission_denied"],
  ]);
  const rows = [];
  for (const test of pilotCases) {
    const geminiO14 = recorded.get(test.signals.join(","));
    if (!geminiO14) throw new Error("No O14 observation for this case");
    const localRule = await decide(rule, syntheticEvidence(test), "original");
    rows.push({ expected: test.expected, geminiO14, localRule });
  }
  return rows;
}

export async function evaluateOrder(provider: InvestigationProvider) {
  const pairs = [];
  for (const scenario of scenarios) {
    const evidence = syntheticEvidence(scenario);
    const original = await decide(provider, evidence, "original");
    const reversed = await decide(provider, evidence, "reversed");
    pairs.push({ id: scenario.id, expected: scenario.expected, original, reversed });
  }
  const ranked = pairs.filter(pair => pair.expected !== "abstain");
  const ambiguous = pairs.filter(pair => pair.expected === "abstain");
  return {
    ranked: ranked.length * 2,
    correctFirst: ranked.reduce((n, p) => n + Number(p.original === p.expected) + Number(p.reversed === p.expected), 0),
    ambiguous: ambiguous.length * 2,
    correctAbstentions: ambiguous.reduce((n, p) => n + Number(p.original === "abstain") + Number(p.reversed === "abstain"), 0),
    changedPairs: pairs.filter(p => p.original !== p.reversed).length,
    pairs,
  };
}
