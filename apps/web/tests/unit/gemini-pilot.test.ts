import { afterEach, expect, it, vi } from "vitest";
import { runGeminiPilot } from "@/lib/services/gemini-pilot";

vi.mock("server-only", () => ({}));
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
