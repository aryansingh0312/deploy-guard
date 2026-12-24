import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Tokenizer } from "@huggingface/tokenizers";
import type { GeminiLocalCounter } from "./gemini-investigation";

export const revision = "4ecc2ba63bcac23ba4a767fc87025b1450f84c9c";
export const assets = {
  "tokenizer.json": { size: 32156428, digest: "91d9cf86906f78e197021fda88214d448e5c120665d0243a8e776e046986c6bc" },
  "tokenizer_config.json": { size: 3082, digest: "9f4fec4b1dc6ecddf8f4a92e9caea5971c0e67d81309f3f9066a2bee8c362633" },
};
export const cacheDir = join(process.cwd(), "node_modules", ".cache", "gemini", revision);
type Asset = keyof typeof assets;

export function verifyAsset(name: Asset, bytes: Buffer) {
  const { size, digest } = assets[name];
  if (bytes.length !== size || createHash("sha256").update(bytes).digest("hex") !== digest) {
    throw new Error("Unexpected Gemini tokenizer asset");
  }
}

async function load(name: Asset) {
  const bytes = await readFile(join(cacheDir, name));
  verifyAsset(name, bytes);
  return JSON.parse(bytes.toString("utf8"));
}

export async function loadGeminiCounter(): Promise<GeminiLocalCounter> {
  const tokenizer = new Tokenizer(await load("tokenizer.json"), await load("tokenizer_config.json"));
  const countText = (text: string) => tokenizer.encode(text, { add_special_tokens: false }).ids.length;
  return {
    model: "gemini-3.1-flash-lite",
    countText,
    countRequest: body => countText(JSON.stringify(body)),
  };
}
