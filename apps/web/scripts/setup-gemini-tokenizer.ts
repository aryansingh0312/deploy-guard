import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { assets, cacheDir, revision, verifyAsset } from "../lib/services/gemini-tokenizer";

async function setup() {
  await mkdir(cacheDir, { recursive: true });
  for (const name of ["tokenizer.json", "tokenizer_config.json"] as const) {
    const url = "https://huggingface.co/google/gemma-4-E4B-it/resolve/" + revision + "/" + name;
    const response = await fetch(url, { signal: AbortSignal.timeout(90_000) });
    if (!response.ok || !response.body) throw new Error("Download failed");
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > assets[name].size) {
          await reader.cancel();
          throw new Error("Unexpected asset size");
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    const bytes = Buffer.concat(chunks);
    verifyAsset(name, bytes);
    await writeFile(join(cacheDir, name), bytes);
    console.log("Verified", name);
  }
}

setup().catch(() => {
  console.error("Could not install pinned tokenizer files. Check connectivity and asset integrity.");
  process.exitCode = 1;
});
