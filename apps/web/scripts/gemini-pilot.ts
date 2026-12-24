import { config } from "dotenv";
import { runGeminiPilot } from "../lib/services/gemini-pilot";
import { loadGeminiCounter } from "../lib/services/gemini-tokenizer";
import { benchmarkGemini } from "../lib/services/investigation-evaluation";

async function main() {
  const mode = process.argv[2];
  if (process.argv.length !== 3 || (mode !== "--live" && mode !== "--live-benchmark")) {
    console.log("No requests sent. Use --live for four synthetic calls or --live-benchmark for sixteen.");
    return;
  }
  config({ path: [".env.local", ".env"], quiet: true });
  const key = process.env.GEMINI_API_KEY;
  if (!key?.trim()) {
    console.error("Missing GEMINI_API_KEY. Set it locally in apps/web/.env.local.");
    process.exitCode = 1;
    return;
  }
  const counter = await loadGeminiCounter();
  if (mode === "--live-benchmark") {
    const scores = await benchmarkGemini(counter, key, row => console.log(JSON.stringify(row)));
    console.log(JSON.stringify(scores));
    return;
  }
  const result = await runGeminiPilot(counter, key);
  console.log(JSON.stringify(result, null, 2));
  if (result.rows.length !== result.planned ||
      result.rows.some(row => !["validated", "abstained"].includes(row.status))) process.exitCode = 1;
}

main().catch(() => {
  console.error("Pilot stopped. Check tokenizer setup, key configuration and any reported HTTP status.");
  process.exitCode = 1;
});
