import "server-only";

import { z } from "zod";

export const mlConfig = z.object({
  origin: z.string().refine((value) => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return (value === url.origin || value === url.origin + "/") &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" && url.hostname === "127.0.0.1"));
  }),
  token: z.string().regex(/^[!-~]{32,}$/),
});

const health = z.strictObject({ apiVersion: z.literal(1), status: z.literal("ok") });
const unavailable = z.strictObject({
  apiVersion: z.literal(1),
  status: z.literal("unavailable"),
  reason: z.enum(["no_eligible_model", "unsupported_schema", "unsupported_attempt"]),
});
const info = unavailable.extend({
  reason: z.literal("no_eligible_model"),
  schemaVersion: z.literal(1),
  modelVersion: z.null(),
});

// Strip all other database fields before serialization.
const projection = z.object({
  schemaVersion: z.int().positive(),
  attempt: z.int().positive(),
  trigger: z.enum(["push", "pull_request"]),
  cutoff: z.date(),
});

type Snapshot = Omit<z.input<typeof projection>, "trigger"> & { trigger: string };
const failureReason = z.enum(["not_configured", "invalid_config", "invalid_snapshot",
  "unauthorized", "timeout", "unreachable", "http_error", "invalid_response"]);
type Failure = z.infer<typeof failureReason>;

export const predictionResult = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), data: unavailable }),
  z.strictObject({ ok: z.literal(false), status: z.literal("unavailable"), reason: failureReason,
    retryable: z.literal(true).optional() }),
]);

export function predictionFields(result: z.input<typeof predictionResult>) {
  const parsed = predictionResult.safeParse(result);
  if (!parsed.success) throw new Error("Invalid prediction result");
  return parsed.data.ok
    ? { status: "UNAVAILABLE", reason: parsed.data.data.reason }
    : { status: "ERROR", reason: parsed.data.reason };
}

type Result<T> = { ok: true; data: T } |
  { ok: false; status: "unavailable"; reason: Failure; retryable?: true };

function failure(reason: Failure) {
  return { ok: false, status: "unavailable", reason } as const;
}

async function request<T>(
  path: "/health" | "/model-info" | "/predict",
  schema: z.ZodType<T>,
  body?: string,
): Promise<Result<T>> {
  const origin = process.env.DEPLOYGUARD_ML_URL;
  const token = process.env.DEPLOYGUARD_ML_TOKEN;
  if (!origin && !token) return failure("not_configured");
  const parsed = mlConfig.safeParse({ origin, token });
  if (!parsed.success) return failure("invalid_config");

  const signal = AbortSignal.timeout(4000);
  try {
    const response = await fetch(new URL(path, parsed.data.origin), {
      method: body ? "POST" : "GET",
      body,
      headers: {
        Authorization: `Bearer ${parsed.data.token}`,
        ...(body && { "Content-Type": "application/json" }),
      },
      redirect: "error",
      cache: "no-store",
      signal,
    });
    if (response.status !== 200 ||
        response.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      await response.body?.cancel();
      if (response.status === 401 || response.status === 403) return failure("unauthorized");
      if (response.status >= 500 && !response.headers.has("retry-after")) {
        return { ...failure("http_error"), retryable: true };
      }
      return failure(response.status === 200 ? "invalid_response" : "http_error");
    }

    const reader = response.body?.getReader();
    if (!reader) return failure("invalid_response");
    const bytes = new Uint8Array(4096);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > bytes.length) {
        await reader.cancel();
        return failure("invalid_response");
      }
      bytes.set(value, size);
      size += value.length;
    }
    const result = schema.safeParse(JSON.parse(new TextDecoder().decode(bytes.subarray(0, size))));
    return result.success ? { ok: true, data: result.data } : failure("invalid_response");
  } catch (error) {
    if (signal.aborted) return failure("timeout");
    return failure(error instanceof SyntaxError ? "invalid_response" : "unreachable");
  }
}

export const getMlHealth = () => request("/health", health);
export const getMlModelInfo = () => request("/model-info", info);

// Only call with a previously authorized, immutable FeatureSnapshot.
export async function requestPrediction(snapshot: Snapshot): Promise<z.infer<typeof predictionResult>> {
  const input = projection.safeParse(snapshot);
  if (!input.success) return failure("invalid_snapshot");
  return request("/predict", unavailable, JSON.stringify(input.data));
}
