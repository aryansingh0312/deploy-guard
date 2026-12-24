import { geminiRequestBody } from "../lib/services/gemini-investigation";
import { loadGeminiCounter } from "../lib/services/gemini-tokenizer";
import { compareRecordedPilot, evaluateOrder, offlineSelection } from "../lib/services/investigation-evaluation";
import type { InvestigationProvider } from "../lib/services/investigation-provider";

async function main() {
  const counter = await loadGeminiCounter();
  for (const method of ["first", "rule"] as const) {
    const provider: InvestigationProvider = {
      countTokens: input => typeof input === "string"
        ? counter.countText(input) : counter.countRequest(geminiRequestBody(input)),
      async generate({ context }) {
        const choice = offlineSelection(context, method);
        return JSON.stringify({ version: 1, highlights: choice ? [choice] : [] });
      },
    };
    const result = await evaluateOrder(provider);
    console.log(JSON.stringify({ offline: method, ...result }, null, 2));
    if (method === "rule") console.table(await compareRecordedPilot(provider));
  }
}

main().catch(() => {
  console.error("Offline evaluation failed. Check tokenizer setup, budgets and fixture validity.");
  process.exitCode = 1;
});
