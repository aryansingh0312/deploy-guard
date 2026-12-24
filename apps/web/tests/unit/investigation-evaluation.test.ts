import { expect, it, vi } from "vitest";
import { compareRecordedPilot, evaluateOrder, offlineSelection } from "@/lib/services/investigation-evaluation";
import type { InvestigationProvider } from "@/lib/services/investigation-provider";

vi.mock("server-only", () => ({}));

function scripted(method: "first" | "rule") {
  const generate = vi.fn<InvestigationProvider["generate"]>(async ({ context }) => {
    const choice = offlineSelection(context, method);
    return JSON.stringify({ version: 1, highlights: choice ? [choice] : [] });
  });
  return { countTokens: () => 100, generate };
}

it("reverses presentation alone and catches the first-item bias", async () => {
  const control = scripted("first");
  expect(await evaluateOrder(control)).toMatchObject({
    ranked: 8, correctFirst: 3, ambiguous: 8, correctAbstentions: 0, changedPairs: 8,
  });
  const calls = control.generate.mock.calls;
  expect(calls).toHaveLength(16);
  for (let i = 0; i < calls.length; i += 2) {
    const a = JSON.parse(calls[i][0].context);
    const b = JSON.parse(calls[i + 1][0].context);
    expect(b).toEqual({ ...a, findings: [...a.findings].reverse() });
    expect(calls[i][0].instructions).toBe(calls[i + 1][0].instructions);
    expect(calls[i][0].context).not.toMatch(/expected|synthetic|job:123|abstain/);
  }
});

it("preserves cited priorities across orders and abstains on incomplete or ambiguous evidence", async () => {
  expect(await evaluateOrder(scripted("rule"))).toMatchObject({
    ranked: 8, correctFirst: 8, ambiguous: 8, correctAbstentions: 8, changedPairs: 0,
  });
  expect(offlineSelection(JSON.stringify({ limitations: [], findings: [
    { category: "typescript_error", evidenceIds: ["E1", "E2"] },
    { category: "failed_tests", evidenceIds: ["E3", "E4"] },
  ] }), "rule")).toBeNull();
});

it("fails the evaluation on an invalid citation instead of crediting an abstention", async () => {
  const provider = scripted("rule");
  provider.generate.mockResolvedValueOnce(JSON.stringify({
    version: 1, highlights: [{ category: "typescript_error", evidenceIds: ["E99"] }],
  }));
  await expect(evaluateOrder(provider)).rejects.toThrow("invalid_output");
  expect(provider.generate).toHaveBeenCalledOnce();
});

it("compares the recorded O14 decisions only on their original cases", async () => {
  const rows = await compareRecordedPilot(scripted("rule"));
  expect(rows).toHaveLength(4);
  expect(rows.filter(r => r.geminiO14 === r.expected)).toHaveLength(1);
  expect(rows.every(r => r.localRule === r.expected)).toBe(true);
});
