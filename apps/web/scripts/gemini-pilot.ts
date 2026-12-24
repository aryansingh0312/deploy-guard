import { config } from "dotenv";
import { runGeminiPilot } from "../lib/services/gemini-pilot";
import { loadGeminiCounter } from "../lib/services/gemini-tokenizer";

async function main() {
  if (process.argv.length !== 3 || process.argv[2] !== "--live") {
    console.log("No requests sent. The four-case synthetic pilot requires explicit --live.");
    return;
  }
  config({ path: [".env.local", ".env"], quiet: true });
  const key = process.env.GEMINI_API_KEY;
  if (!key?.trim()) {
    console.error("Missing GEMINI_API_KEY. Set it locally in apps/web/.env.local.");
    process.exitCode = 1;
    return;
  }
  const result = await runGeminiPilot(await loadGeminiCounter(), key);
  console.log(JSON.stringify(result, null, 2));
  if (result.rows.length !== result.planned ||
      result.rows.some(row => !["validated", "abstained"].includes(row.status))) process.exitCode = 1;
}

main().catch(() => {
  console.error("Pilot setup failed. Check the local tokenizer and key configuration.");
  process.exitCode = 1;
});
