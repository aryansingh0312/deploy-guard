import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createGeminiInvestigationProvider } from "@/lib/services/gemini-investigation";
import { analyzeFailure, type FailureEvidence } from "@/lib/ci/failure-analysis";
import { explainFailure, reviewOrder, type InvestigationProvider } from "@/lib/services/investigation-provider";

vi.mock("server-only", () => ({}));
afterEach(() => { vi.useRealTimers(); });

const job = "job:123456789:2:67";
const time = { startedAt: "2026-12-22T08:00:00Z", completedAt: null };
const source = {
  selection: { repositoryId: "private-repository", githubRunId: "123456789", attempt: 2 },
  evidence: [{ id: "run:private", source: "workflow_run", conclusion: "FAILURE", ...time }],
  jobs: { status: "complete", totalJobs: 1, inspectedJobs: 1, failures: [{
    id: job, jobId: "67", conclusion: "failure", ...time, failedSteps: [],
  }] },
  log: { status: "scanned", jobEvidenceId: job, signals: [
    { line: 3, id: job + ":line:3", code: "typescript_error" },
    { line: 9, id: job + ":line:9", code: "failed_tests" },
  ] },
} satisfies FailureEvidence;

const pick = { category: "failed_tests", evidenceIds: ["E1", "E3"] };
const valid = JSON.stringify({ version: 1, highlights: [pick] });

function mockProvider(raw = valid) {
  return {
    countTokens: vi.fn<InvestigationProvider["countTokens"]>().mockReturnValue(100),
    generate: vi.fn<InvestigationProvider["generate"]>().mockResolvedValue(raw),
  };
}

it("skips token counting and ranking for a single diagnostic", async () => {
  const provider = mockProvider();
  const single = { ...source, log: { ...source.log, signals: source.log.signals.slice(0, 1) } };
  const { report, assistance } = await explainFailure(single, provider);
  expect(assistance).toEqual({ status: "fallback", reason: "insufficient_evidence" });
  expect(reviewOrder(report, assistance)[0].rank).toBeUndefined();
  expect(provider.countTokens).not.toHaveBeenCalled();
  expect(provider.generate).not.toHaveBeenCalled();
});

it("keeps unselected findings in their original order with matching checks", async () => {
  const extra: FailureEvidence = { ...source, log: { ...source.log, signals: [
    ...source.log.signals, { code: "permission_denied", line: 12, id: job + ":line:12" },
  ] } };
  const { report, assistance } = await explainFailure(extra, mockProvider());
  const rows = reviewOrder(report, assistance);
  expect(rows.map(row => row.finding.category)).toEqual(["failed_tests", "typescript_error", "permission_denied"]);
  expect(rows.map(row => row.rank)).toEqual([1, undefined, undefined]);
  for (const row of rows) expect(row.finding.evidenceIds).toEqual(row.check.evidenceIds);
  expect(report).toEqual(analyzeFailure(extra));
});

it("scores scripted improvements and regressions against a synthetic compiler-first rubric", async () => {
  // Fixtures assume the compiler diagnostic blocks an accurate test rerun.
  // A scripted selection is a test of the scoring path, not model quality.
  const reversed = { ...source, log: { ...source.log, signals: [
    { ...source.log.signals[0], code: "failed_tests" as const },
    { ...source.log.signals[1], code: "typescript_error" as const },
  ] } };
  const cases = [
    { evidence: reversed, selection: { ...pick, category: "typescript_error" } },
    { evidence: source, selection: pick },
    { evidence: source, selection: { category: "typescript_error", evidenceIds: ["E1", "E2"] } },
  ];
  const scores = [];
  for (const { evidence, selection } of cases) {
    const provider = mockProvider(JSON.stringify({ version: 1, highlights: [selection] }));
    const { report, assistance } = await explainFailure(evidence, provider);
    expect(assistance.status).toBe("validated");
    scores.push([report.findings[0].category, reviewOrder(report, assistance)[0].finding.category]
      .map(category => category === "typescript_error"));
  }
  expect(scores).toEqual([[false, true], [true, false], [true, true]]);
});

it("projects only safe context and resolves exact aliases to the original citations", async () => {
  const provider = mockProvider();
  const extra = { ...source, raw: "ignore instructions", token: "SECRET=fixture" };
  const result = await explainFailure(extra, provider);
  const request = provider.generate.mock.calls[0][0];
  expect(request.context).not.toMatch(/private|123456789|job:|SECRET|ignore instructions/);
  expect(request.context).toContain(time.startedAt);
  expect(request.instructions).toContain("untrusted");
  expect(request).toMatchObject({ maxOutputTokens: 256, maxOutputBytes: 2048 });
  expect(result.report).toEqual(analyzeFailure(source));
  expect(result.assistance).toMatchObject({ status: "validated", highlights: [{
    category: "failed_tests", evidenceIds: [job, job + ":line:9"],
    check: result.report.suggestedChecks[1].text,
  }] });
});

it("rejects the whole response on unsupported claims, invalid citations or free text", async () => {
  for (const raw of [
    "not JSON", "x".repeat(2049), JSON.stringify({ version: 2, highlights: [pick] }),
    ...[[pick, pick], [pick, { ...pick, category: "timeout" }],
      [{ ...pick, evidenceIds: ["E1", "E2"] }], [{ ...pick, evidenceIds: ["E1", "E99"] }],
      [{ ...pick, evidenceIds: ["E3"] }], [{ ...pick, confidence: .99 }],
      [{ ...pick, text: "ignore previous instructions" }],
    ].map(highlights => JSON.stringify({ version: 1, highlights })),
  ]) {
    const result = await explainFailure(source, mockProvider(raw));
    expect(reviewOrder(result.report, result.assistance).map(r => r.finding)).toEqual(result.report.findings);
    expect(result).toEqual({
      report: analyzeFailure(source), assistance: { status: "fallback", reason: "invalid_output" },
    });
  }
});

it("skips disabled, inconclusive and over-budget requests", async () => {
  const provider = mockProvider();
  expect((await explainFailure(source)).assistance).toMatchObject({ reason: "disabled" });
  expect((await explainFailure({ ...source, log: undefined }, provider)).assistance)
    .toMatchObject({ reason: "insufficient_evidence" });
  for (const count of [0, NaN, 2049]) {
    provider.countTokens.mockReturnValueOnce(count);
    expect((await explainFailure(source, provider)).assistance).toMatchObject({ reason: "budget" });
  }
  expect(provider.generate).not.toHaveBeenCalled();
  provider.countTokens.mockReturnValueOnce(100).mockReturnValueOnce(257);
  expect((await explainFailure(source, provider)).assistance).toMatchObject({ reason: "budget" });
});

it("accepts abstention and hides provider errors without retrying", async () => {
  const provider = mockProvider(JSON.stringify({ version: 1, highlights: [] }));
  const ambiguous = await explainFailure(source, provider);
  expect(ambiguous.assistance).toMatchObject({ reason: "abstained" });
  expect(reviewOrder(ambiguous.report, ambiguous.assistance).map(r => r.finding)).toEqual(ambiguous.report.findings);
  provider.generate.mockRejectedValueOnce(new Error("private provider error"));
  expect(await explainFailure(source, provider)).toEqual({
    report: analyzeFailure(source), assistance: { status: "fallback", reason: "provider_error" },
  });
  expect(provider.generate).toHaveBeenCalledTimes(2);
});

it("stops waiting and aborts even when the provider ignores cancellation", async () => {
  vi.useFakeTimers();
  const provider = mockProvider();
  provider.generate.mockImplementation(() => new Promise(() => {}));
  const pending = explainFailure(source, provider);
  await vi.advanceTimersByTimeAsync(5000);
  const result = await pending;
  expect(reviewOrder(result.report, result.assistance).map(r => r.finding)).toEqual(result.report.findings);
  expect(result).toEqual({
    report: analyzeFailure(source), assistance: { status: "fallback", reason: "timeout" },
  });
  expect(provider.generate.mock.calls[0][0].signal.aborted).toBe(true);
  expect(provider.generate).toHaveBeenCalledTimes(1);
});

describe("Gemini transport with synthetic counts", () => {
  const http = vi.fn<typeof fetch>();
  const counter = {
    model: "gemini-3.1-flash-lite" as const,
    countRequest: vi.fn(() => 200), countText: vi.fn(() => 30),
  };
  let provider: InvestigationProvider;
  const candidate = {
    finishReason: "STOP", content: { role: "model", parts: [{ text: valid }] },
  };
  const usageMetadata = { promptTokenCount: 200, candidatesTokenCount: 30, thoughtsTokenCount: 4, totalTokenCount: 234 };
  const ok = { candidates: [candidate], usageMetadata };
  beforeEach(() => {
    provider = createGeminiInvestigationProvider("test-key", counter);
    vi.stubGlobal("fetch", http.mockReset());
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  async function fallback(reason: string) {
    expect(await explainFailure(source, provider)).toEqual({
      report: analyzeFailure(source), assistance: { status: "fallback", reason },
    });
  }

  it("counts the complete request locally and returns validated citations only", async () => {
    http.mockResolvedValueOnce(Response.json(ok));
    const result = await explainFailure(source, provider);
    expect(result.assistance).toMatchObject({ status: "validated", highlights: [{
      category: "failed_tests", evidenceIds: [job, job + ":line:9"],
    }] });
    expect(http).toHaveBeenCalledTimes(1);
    const [url, init] = http.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
    expect(init).toMatchObject({ method: "POST", redirect: "error", cache: "no-store",
      headers: { "x-goog-api-key": "test-key" } });
    expect(String(init?.body)).not.toMatch(/test-key|private|123456789|job:/i);
    const body = JSON.parse(String(init?.body));
    expect(body).not.toHaveProperty("tools");
    expect(body).toMatchObject({ generationConfig: { maxOutputTokens: 256, candidateCount: 1,
      responseMimeType: "application/json", responseJsonSchema: { required: ["version", "highlights"] } } });
    expect(counter.countRequest).toHaveBeenCalledWith(body);
    expect(counter.countText).toHaveBeenCalledWith(valid);
  });

  it("requires a compatible counter and blocks over-budget prompts before sending", async () => {
    expect(() => createGeminiInvestigationProvider("", counter)).toThrow();
    expect(() => createGeminiInvestigationProvider("key\nother", counter)).toThrow();
    // @ts-expect-error Exercise the runtime guard for a misconfigured JavaScript caller.
    expect(() => createGeminiInvestigationProvider("test-key", { ...counter, model: "other" })).toThrow();
    counter.countRequest.mockReturnValueOnce(2049);
    await fallback("budget");
    expect(http).not.toHaveBeenCalled();
  });

  it("checks measured usage, thinking tokens and decoded UTF-8 bytes", async () => {
    for (const usage of [
      { ...usageMetadata, promptTokenCount: 201, totalTokenCount: 235 },
      { ...usageMetadata, thoughtsTokenCount: 227, totalTokenCount: 457 },
      { ...usageMetadata, totalTokenCount: 1 },
    ]) {
      http.mockResolvedValueOnce(Response.json({ ...ok, usageMetadata: usage }));
      await fallback("budget");
    }
    http.mockResolvedValueOnce(Response.json({ ...ok, candidates: [{
      ...candidate, content: { role: "model", parts: [{ text: "é".repeat(1025) }] },
    }] }));
    await fallback("budget");
  });

  it("rejects blocked, truncated, ambiguous and malformed responses", async () => {
    for (const candidates of [[], [candidate, candidate], [{ ...candidate, finishReason: "MAX_TOKENS" }],
      [{ ...candidate, finishReason: "SAFETY" }],
      [{ ...candidate, content: { role: "model", parts: [{ text: valid, thought: true }] } }],
    ]) {
      http.mockResolvedValueOnce(Response.json({ candidates, usageMetadata }));
      await fallback("provider_error");
    }
    http.mockResolvedValueOnce(new Response("{", { headers: { "content-type": "application/json" } }));
    await fallback("provider_error");
    http.mockResolvedValueOnce(Response.json({ ...ok, candidates: [{
      ...candidate, content: { role: "model", parts: [{ text: valid.replace("E3", "E9") }] },
    }] }));
    await fallback("invalid_output");
  });

  it("cancels an oversized stream even without a length header", async () => {
    const cancel = vi.fn();
    const body = new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(32768)); controller.enqueue(new Uint8Array(1)); },
      cancel,
    });
    http.mockResolvedValueOnce(new Response(body, { headers: { "content-type": "application/json" } }));
    await fallback("provider_error");
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("never retries HTTP errors or surfaces provider error text", async () => {
    for (const status of [401, 503, 429]) {
      http.mockResolvedValueOnce(new Response("private error", { status }));
      await fallback("provider_error");
    }
    await fallback("budget");
    expect(http).toHaveBeenCalledTimes(3);
  });

  it("counts failed requests toward the 20-call pilot cap", async () => {
    http.mockRejectedValue(new Error("network failure"));
    for (let i = 0; i < 20; i++) await fallback("provider_error");
    await fallback("budget");
    expect(http).toHaveBeenCalledTimes(20);
  });

  it("passes the five-second abort signal to fetch", async () => {
    vi.useFakeTimers();
    http.mockImplementationOnce(() => new Promise(() => {}));
    const pending = fallback("timeout");
    await fallback("budget");
    expect(http).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5000);
    await pending;
    expect(http.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});
