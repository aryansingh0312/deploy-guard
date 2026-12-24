import "server-only";
import { z } from "zod";
import { setTimeout as delay } from "node:timers/promises";
import { createGeminiInvestigationProvider, type GeminiLocalCounter, type GeminiMetrics } from "./gemini-investigation";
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

class EvaluationFailure extends Error {
  constructor(readonly reason: string) {
    super("Evaluation failed: " + reason);
  }
}

async function decide(provider: InvestigationProvider, evidence: ReturnType<typeof syntheticEvidence>,
  order: "original" | "reversed") {
  const { assistance } = await explainFailure(evidence, provider, order);
  if (assistance.status === "validated") return assistance.highlights[0].category;
  if (assistance.reason === "abstained") return "abstain";
  throw new EvaluationFailure(assistance.reason);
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
  return runPairs((evidence, order) => decide(provider, evidence, order));
}

async function runPairs(run: (
  evidence: ReturnType<typeof syntheticEvidence>, order: "original" | "reversed", id: string,
) => ReturnType<typeof decide>) {
  const pairs = [];
  for (const scenario of scenarios) {
    const evidence = syntheticEvidence(scenario);
    const original = await run(evidence, "original", scenario.id);
    const reversed = await run(evidence, "reversed", scenario.id);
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

export async function benchmarkGemini(counter: GeminiLocalCounter, key: string,
  progress: (row: { id: string; order: string; latencyMs: number; selected: string | null;
    metrics?: GeminiMetrics; failure?: string }) => void) {
  if (scenarios.length * 2 !== 16) throw new Error("Benchmark size changed");
  let measurement: { metrics?: GeminiMetrics } = {};
  const provider = createGeminiInvestigationProvider(key, counter, metrics => { measurement.metrics = metrics; });
  let nextStart = 0;
  const latencies: number[] = [];
  const tokens = { prompt: 0, candidate: 0, thinking: 0, total: 0 };
  const scores = await runPairs(async (evidence, order, id) => {
    const wait = nextStart - performance.now();
    if (wait > 0) await delay(Math.ceil(wait));
    measurement = {};
    const start = performance.now();
    nextStart = start + 12_500;
    let selected: Awaited<ReturnType<typeof decide>> | null = null;
    let failure: string | undefined;
    try {
      selected = await decide(provider, evidence, order);
      const usage = measurement.metrics?.usage;
      if (!usage) throw new Error("Missing usage");
      tokens.prompt += usage.promptTokenCount;
      tokens.candidate += usage.candidatesTokenCount;
      tokens.thinking += usage.thoughtsTokenCount;
      tokens.total += usage.totalTokenCount;
      return selected;
    } catch (error) {
      failure = error instanceof EvaluationFailure ? error.reason : "incomplete";
      throw error;
    } finally {
      const latencyMs = Math.round(performance.now() - start);
      latencies.push(latencyMs);
      progress({ id, order, latencyMs, selected, failure, ...measurement });
    }
  });
  return { ...scores, tokens, meanLatencyMs: latencies.reduce((a, b) => a + b, 0) / latencies.length };
}
