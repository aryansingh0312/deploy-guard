import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getMlHealth, getMlModelInfo, requestPrediction } from "@/lib/services/ml-client";

vi.mock("server-only", () => ({}));

const origin = "http://127.0.0.1:8001";
const token = "a".repeat(32);
const snapshot = {
  attempt: 1, schemaVersion: 1, trigger: "push", cutoff: new Date("2026-12-22T10:00:00Z"),
};
const unavailable = { apiVersion: 1, status: "unavailable", reason: "no_eligible_model" };
const send = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("DEPLOYGUARD_ML_URL", origin);
  vi.stubEnv("DEPLOYGUARD_ML_TOKEN", token);
  vi.stubGlobal("fetch", send);
});

afterEach(() => {
  send.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("projects only the authorized fields and preserves model unavailability", async () => {
  send.mockResolvedValue(Response.json(unavailable));
  const row = { ...snapshot, repositoryId: "private", churn: BigInt(10) };
  expect(await requestPrediction(row)).toEqual({ ok: true, data: unavailable });
  const [url, options] = send.mock.calls[0];
  expect(String(url)).toBe(origin + "/predict");
  expect(options).toMatchObject({
    method: "POST", redirect: "error", cache: "no-store",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
  });
  expect(JSON.parse(String(options?.body))).toEqual({ ...snapshot, cutoff: snapshot.cutoff.toISOString() });
});

it("distinguishes health from eligibility", async () => {
  const health = { apiVersion: 1, status: "ok" };
  const info = { ...unavailable, schemaVersion: 1, modelVersion: null };
  send.mockResolvedValueOnce(Response.json(health)).mockResolvedValueOnce(Response.json(info));
  expect(await getMlHealth()).toEqual({ ok: true, data: health });
  expect(await getMlModelInfo()).toEqual({ ok: true, data: info });
  expect(send.mock.calls.map(([url]) => String(url))).toEqual([origin + "/health", origin + "/model-info"]);
});

it("skips invalid configuration and snapshots without network calls", async () => {
  for (const url of ["bad", "http://example.com", origin + "/path", "https://user@example.com"]) {
    vi.stubEnv("DEPLOYGUARD_ML_URL", url);
    expect(await getMlHealth()).toMatchObject({ reason: "invalid_config" });
  }
  vi.stubEnv("DEPLOYGUARD_ML_URL", origin);
  vi.stubEnv("DEPLOYGUARD_ML_TOKEN", "short");
  expect(await getMlHealth()).toMatchObject({ reason: "invalid_config" });
  vi.stubEnv("DEPLOYGUARD_ML_URL", "");
  vi.stubEnv("DEPLOYGUARD_ML_TOKEN", "");
  expect(await getMlHealth()).toMatchObject({ reason: "not_configured" });
  for (const change of [{ attempt: 0 }, { cutoff: new Date(NaN) }, { trigger: "other" }]) {
    expect(await requestPrediction({ ...snapshot, ...change })).toMatchObject({ reason: "invalid_snapshot" });
  }
  expect(send).not.toHaveBeenCalled();
});

it("rejects unexpected scores, versions, malformed and oversized replies", async () => {
  for (const response of [
    Response.json({ ...unavailable, score: 0.9 }),
    Response.json({ ...unavailable, apiVersion: 2 }),
    new Response("private", { headers: { "Content-Type": "application/json" } }),
    new Response("private"), Response.json("x".repeat(4096)),
  ]) {
    send.mockResolvedValueOnce(response);
    expect(await requestPrediction(snapshot)).toEqual({
      ok: false, status: "unavailable", reason: "invalid_response",
    });
  }
});

it("redacts errors and never retries", async () => {
  send.mockResolvedValueOnce(new Response(token, { status: 401 }))
    .mockResolvedValueOnce(new Response(token, { status: 503 }))
    .mockRejectedValueOnce(new Error(token));
  for (const reason of ["unauthorized", "http_error", "unreachable"]) {
    expect(await requestPrediction(snapshot)).toEqual({ ok: false, status: "unavailable", reason,
      ...(reason === "http_error" && { retryable: true }) });
  }
  expect(send).toHaveBeenCalledTimes(3);
});

it("applies a deadline to the request", async () => {
  const signal = AbortSignal.abort();
  const deadline = vi.spyOn(AbortSignal, "timeout").mockReturnValue(signal);
  send.mockImplementation(async (_, init) => {
    init?.signal?.throwIfAborted();
    return Response.json(unavailable);
  });
  expect(await requestPrediction(snapshot)).toMatchObject({ reason: "timeout" });
  expect(deadline).toHaveBeenCalledWith(4000);
});
