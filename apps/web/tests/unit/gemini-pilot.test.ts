import { afterEach, expect, it, vi } from "vitest";
import { runGeminiPilot } from "@/lib/services/gemini-pilot";
import { benchmarkGemini } from "@/lib/services/investigation-evaluation";
import { setTimeout as delay } from "node:timers/promises";

vi.mock("server-only", () => ({}));
vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn(async () => {}) }));
afterEach(() => { vi.unstubAllGlobals(); });

const counter = {
  model: "gemini-3.1-flash-lite" as const, countRequest: () => 400, countText: () => 21,
};

function reply(category?: string, line = "E2") {
  const highlights = category ? [{ category, evidenceIds: ["E1", line] }] : [];
  return Response.json({
    candidates: [{ finishReason: "STOP", content: {
      role: "model", parts: [{ text: JSON.stringify({ version: 1, highlights }), thoughtSignature: "discard-me" }],
    } }],
    usageMetadata: { promptTokenCount: 300, candidatesTokenCount: 20, thoughtsTokenCount: 8, totalTokenCount: 328 },
  });
}

it("paces exactly sixteen requests and counts deliberate abstentions and usage", async () => {
  const http = vi.fn<typeof fetch>().mockImplementation(async () => reply());
  vi.stubGlobal("fetch", http);
  const progress = vi.fn();
  const result = await benchmarkGemini(counter, "fake-secret", progress);
  expect(http).toHaveBeenCalledTimes(16);
  expect(delay).toHaveBeenCalledTimes(15);
  expect(progress).toHaveBeenCalledTimes(16);
  expect(result).toMatchObject({ ranked: 8, correctFirst: 0, ambiguous: 8,
    correctAbstentions: 8, changedPairs: 0,
    tokens: { prompt: 4800, candidate: 320, thinking: 128, total: 5248 } });
  expect(JSON.stringify(progress.mock.calls)).not.toMatch(/discard-me|fake-secret|evidenceIds/);
});

it("stops the paired benchmark on a failed response without treating it as abstention", async () => {
  const http = vi.fn<typeof fetch>().mockResolvedValueOnce(reply())
    .mockResolvedValueOnce(new Response("private", { status: 429 }));
  vi.stubGlobal("fetch", http);
  const progress = vi.fn();
  await expect(benchmarkGemini(counter, "fixture", progress)).rejects.toThrow("provider_error");
  expect(http).toHaveBeenCalledTimes(2);
  expect(progress).toHaveBeenLastCalledWith(expect.objectContaining({
    order: "reversed", selected: null, failure: "provider_error", metrics: { httpStatus: 429, localInput: 400 },
  }));
});

it("reports a safe timeout reason without crediting a decision or retrying", async () => {
  vi.useFakeTimers();
  try {
    const http = vi.fn<typeof fetch>().mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal("fetch", http);
    const progress = vi.fn();
    const stopped = expect(benchmarkGemini(counter, "fixture", progress)).rejects.toThrow("timeout");
    await vi.advanceTimersByTimeAsync(5000);
    await stopped;
    expect(http).toHaveBeenCalledOnce();
    expect(progress).toHaveBeenCalledWith(expect.objectContaining({ selected: null, failure: "timeout" }));
  } finally {
    vi.useRealTimers();
  }
});

it("measures a fixed pilot without leaking the rubric, credentials or raw provider data", async () => {
  const http = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(reply("typescript_error"))
    .mockResolvedValueOnce(reply("typescript_error", "E3"))
    .mockResolvedValueOnce(reply("dependency_resolution", "E3"))
    .mockResolvedValueOnce(reply());
  vi.stubGlobal("fetch", http);
  const report = await runGeminiPilot(counter, "fake-secret");
  expect(report).toMatchObject({ rankedCases: 3, baselineCorrect: 1, providerCorrect: 3, correctAbstentions: 1 });
  expect(report.rows[0]).toMatchObject({ localOutput: 21, metrics: {
    httpStatus: 200, localInput: 400, usage: { totalTokenCount: 328 },
  } });
  expect(JSON.stringify(report)).not.toMatch(/discard-me|fake-secret|evidenceIds/);
  expect(http).toHaveBeenCalledTimes(4);
  for (const [, init] of http.mock.calls) {
    expect(String(init?.body)).not.toMatch(/expected|synthetic|job:123|fake-secret/);
  }
});

it("stops on rate limiting and never scores an error as abstention", async () => {
  const http = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("private", { status: 429 }));
  vi.stubGlobal("fetch", http);
  const result = await runGeminiPilot(counter, "fixture");
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0]).toMatchObject({ selected: null, status: "provider_error", metrics: { httpStatus: 429 } });
  expect(result.correctAbstentions).toBe(0);
  expect(JSON.stringify(result)).not.toContain("private");
});

it("keeps measured usage on invalid citations and stops before the next request", async () => {
  const http = vi.fn<typeof fetch>().mockResolvedValueOnce(reply("failed_tests", "E9"));
  vi.stubGlobal("fetch", http);
  const result = await runGeminiPilot(counter, "fixture");
  expect(http).toHaveBeenCalledOnce();
  expect(result.rows[0]).toMatchObject({ status: "invalid_output", metrics: { usage: { totalTokenCount: 328 } } });
});
