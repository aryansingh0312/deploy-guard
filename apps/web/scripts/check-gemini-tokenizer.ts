import assert from "node:assert/strict";
import { loadGeminiCounter } from "../lib/services/gemini-tokenizer";
import { geminiRequestBody } from "../lib/services/gemini-investigation";
import { explainFailure, investigationLimits } from "../lib/services/investigation-provider";

// Independent reference counts from Python tokenizers 0.22.2, no special tokens.
const reply = '{"version":1,"highlights":[{"category":"failed_tests","evidenceIds":["E1","E3"]}]}';
const vectors: [string, number][] = [
  ["", 0], ["Hello world", 2], ["Δ ошибки हिंदी 🚀", 5], ["\tA\r\n  B", 6],
  ["error TS2322: Type 'null' is not assignable.", 16], [reply, 23], ["⚙️", 2],
  ["a".repeat(8192), 1024], ["é".repeat(1024), 1024], ["e\u0301", 2],
  ["<bos>", 1], ["2026-12-24T12:01:05Z", 20],
];

async function check() {
  const counter = await loadGeminiCounter();
  for (const [input, expected] of vectors) assert.equal(counter.countText(input), expected);

  const time = { startedAt: null, completedAt: null };
  const job = "job:123:1:67";
  let inputTokens = 0;
  const result = await explainFailure({
    selection: { repositoryId: "synthetic", githubRunId: "123", attempt: 1 },
    evidence: [{ id: "run:synthetic", source: "workflow_run", conclusion: "FAILURE", ...time }],
    jobs: { status: "complete", inspectedJobs: 1, totalJobs: 1, failures: [
      { id: job, jobId: "67", conclusion: "failure", ...time, failedSteps: [] },
    ] },
    log: { status: "scanned", jobEvidenceId: job, signals: [
      { id: job + ":line:2", line: 2, code: "typescript_error" },
      { id: job + ":line:3", line: 3, code: "failed_tests" },
    ] },
  }, {
    countTokens(input) {
      if (typeof input === "string") return counter.countText(input);
      inputTokens = counter.countRequest(geminiRequestBody(input));
      return inputTokens;
    },
    async generate() { return reply; },
  });
  assert.equal(result.assistance.status, "validated");
  assert.equal(inputTokens, 372, "Review request or schema changes against the reference tokenizer");
  assert.ok(inputTokens > 0 && inputTokens <= investigationLimits.inputTokens);
  console.log("Offline vectors passed", vectors.length);
  console.log("Serialized request tokens", inputTokens, "synthetic reply tokens", counter.countText(reply));
}

check().catch(() => {
  console.error("Offline tokenizer check failed. Verify the pinned assets with pnpm --filter web gemini:setup.");
  process.exitCode = 1;
});
