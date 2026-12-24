import "server-only";
import { z } from "zod";
import {
  highlightCategories, InvestigationBudgetError, investigationLimits as limits,
  type InvestigationProvider,
} from "./investigation-provider";

const model = "gemini-3.1-flash-lite";
const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent";
const maxEnvelopeBytes = 32 * 1024;
const pilotRequests = 20;

const responseJsonSchema = {
  type: "object", additionalProperties: false, required: ["version", "highlights"],
  properties: {
    version: { type: "integer", enum: [1] },
    highlights: {
      type: "array", maxItems: 3,
      items: {
        type: "object", additionalProperties: false, required: ["category", "evidenceIds"],
        properties: {
          category: { type: "string", enum: highlightCategories },
          evidenceIds: { type: "array", minItems: 1, maxItems: 2, items: { type: "string" } },
        },
      },
    },
  },
} as const;

export function geminiRequestBody({ instructions, context }: { instructions: string; context: string }) {
  return {
    systemInstruction: { parts: [{ text: instructions }] },
    contents: [{ role: "user", parts: [{ text: context }] }],
    generationConfig: {
      maxOutputTokens: limits.outputTokens, candidateCount: 1,
      responseMimeType: "application/json", responseJsonSchema,
    },
  };
}

// A model-specific counter must include system, message and schema overhead.
// The remote countTokens API cannot satisfy this synchronous contract.
export interface GeminiLocalCounter {
  model: typeof model;
  countRequest(request: ReturnType<typeof geminiRequestBody>): number;
  countText(text: string): number;
}

const envelope = z.object({
  candidates: z.tuple([z.object({
    finishReason: z.literal("STOP"),
    content: z.object({
      role: z.literal("model"),
      parts: z.tuple([z.strictObject({
        text: z.string().min(1), thought: z.literal(false).optional(),
        thoughtSignature: z.string().optional(),
      })]),
    }),
  })]),
  usageMetadata: z.object({
    promptTokenCount: z.int().positive(), candidatesTokenCount: z.int().positive(),
    thoughtsTokenCount: z.int().nonnegative().default(0), totalTokenCount: z.int().positive(),
  }),
});

async function readResponse(response: Response, signal: AbortSignal) {
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (!response.ok || type !== "application/json" || !response.body ||
      Number(response.headers.get("content-length")) > maxEnvelopeBytes) {
    await response.body?.cancel();
    throw new Error("Gemini response unavailable");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxEnvelopeBytes) {
        await reader.cancel();
        throw new Error("Gemini response too large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, size));
  return envelope.parse(JSON.parse(text));
}

// No environment lookup or automatic registration. Only the server can supply
// credentials and a verified local counter. The dashboard remains unconfigured.
export type GeminiMetrics = {
  httpStatus: number;
  localInput: number;
  usage?: z.infer<typeof envelope>["usageMetadata"];
};

export function createGeminiInvestigationProvider(
  apiKey: string, counter: GeminiLocalCounter, observe?: (metrics: GeminiMetrics) => void,
): InvestigationProvider {
  if (typeof apiKey !== "string" || !/^[\x21-\x7e]{1,512}$/.test(apiKey) ||
      counter?.model !== model || typeof counter.countRequest !== "function" ||
      typeof counter.countText !== "function") throw new Error("Invalid Gemini configuration");
  // A pilot must reuse one instance. This is not a persistent billing quota.
  let remaining = pilotRequests;
  let busy = false;
  return {
    countTokens(input) {
      return typeof input === "string" ? counter.countText(input) : counter.countRequest(geminiRequestBody(input));
    },
    async generate(request) {
      if (busy || remaining === 0) throw new InvestigationBudgetError();
      busy = true;
      try {
        return await send(request);
      } finally {
        busy = false;
      }
    },
  };

  async function send(request: Parameters<InvestigationProvider["generate"]>[0]) {
    const { signal, maxOutputBytes, maxOutputTokens } = request;
    signal.throwIfAborted();
    const body = geminiRequestBody(request);
    const inputTokens = counter.countRequest(body);
    if (!Number.isSafeInteger(inputTokens) || inputTokens < 1 || inputTokens > limits.inputTokens ||
        maxOutputTokens !== limits.outputTokens || maxOutputBytes !== limits.outputBytes) {
      throw new InvestigationBudgetError();
    }
    remaining--;
    const response = await fetch(endpoint, {
      method: "POST", signal, cache: "no-store", redirect: "error",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
    });
    if (response.status === 429) remaining = 0;
    const metrics = { httpStatus: response.status, localInput: inputTokens };
    observe?.(metrics);
    const { candidates, usageMetadata: usage } = await readResponse(response, signal);
    observe?.({ ...metrics, usage: { ...usage } });
    const generated = usage.candidatesTokenCount + usage.thoughtsTokenCount;
    if (usage.promptTokenCount > inputTokens || generated > maxOutputTokens ||
        usage.totalTokenCount !== usage.promptTokenCount + generated) {
      throw new InvestigationBudgetError();
    }
    const raw = candidates[0].content.parts[0].text;
    if (Buffer.byteLength(raw) > maxOutputBytes) throw new InvestigationBudgetError();
    return raw;
  }
}
