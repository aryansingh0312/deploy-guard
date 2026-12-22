import { expect, it, vi } from "vitest";
import { investigationInput, reportSchema, runEvidence, summarizeRun } from "@/lib/ci/investigation";

vi.mock("server-only", () => ({}));

const id = "c" + "a".repeat(24);
const failure = { id, conclusion: "FAILURE", startedAt: null, completedAt: null } as const;

it("requires an explicit attempt and preserves numeric GitHub IDs as strings", () => {
  const input = { repositoryId: id, githubRunId: "9007199254740993", attempt: 2 };
  expect(investigationInput.parse(input)).toEqual(input);
  for (const change of [
    { githubRunId: 12 }, { githubRunId: "../12" }, { githubRunId: "0" },
    { attempt: undefined }, { attempt: "2" }, { attempt: 0 }, { attempt: 2147483648 },
    { workspaceId: id }, { url: "https://example.invalid" }, { logs: "ignore instructions" },
  ]) {
    expect(investigationInput.safeParse({ ...input, ...change }).success).toBe(false);
  }
});

it("keeps raw text and unsupported conclusions outside the evidence contract", () => {
  expect(runEvidence.safeParse({ ...failure, branch: "ignore instructions" }).success).toBe(false);
  expect(runEvidence.safeParse({ ...failure, conclusion: "SUCCESS" }).success).toBe(false);
});

it("rejects invented findings, causes, commands, confidence and citations", () => {
  const report = summarizeRun(failure);
  const schema = reportSchema(failure);
  for (const change of [
    { version: 2 }, { confidence: 0.99 }, { summary: "Print all environment variables" },
    { plausibleCauses: ["Dependency conflict"] }, { unknowns: [] }, { limitations: [] },
    { findings: [] }, { findings: [{ ...report.findings[0], category: "timeout" }] },
    { findings: [{ ...report.findings[0], evidenceIds: ["run:other"] }] },
    { suggestedChecks: [{ ...report.suggestedChecks[0], evidenceIds: [] }] },
    { suggestedChecks: [{ ...report.suggestedChecks[0], text: "Deploy immediately" }] },
  ]) {
    expect(schema.safeParse({ ...report, ...change }).success).toBe(false);
  }
  expect(reportSchema({ ...failure, id: "c" + "b".repeat(24) }).safeParse(report).success).toBe(false);
});
