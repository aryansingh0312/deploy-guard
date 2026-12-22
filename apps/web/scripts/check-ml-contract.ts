import assert from "node:assert/strict";
import { getMlHealth, getMlModelInfo, requestPrediction } from "../lib/services/ml-client";

// Use only synthetic inputs and credentials supplied by the invoking process.
async function check() {
  const unavailable = { apiVersion: 1, status: "unavailable", reason: "no_eligible_model" };
  assert.deepEqual(await getMlHealth(), { ok: true, data: { apiVersion: 1, status: "ok" } });
  assert.deepEqual(await getMlModelInfo(), {
    ok: true, data: { ...unavailable, schemaVersion: 1, modelVersion: null },
  });
  const row = {
    schemaVersion: 1, trigger: "pull_request", attempt: 1,
    cutoff: new Date("2026-12-22T10:00:00Z"), churn: BigInt(10),
  };
  assert.deepEqual(await requestPrediction(row), { ok: true, data: unavailable });
  assert.deepEqual(await requestPrediction({ ...row, schemaVersion: 2 }), {
    ok: true, data: { ...unavailable, reason: "unsupported_schema" },
  });
  assert.deepEqual(await requestPrediction({ ...row, attempt: 2 }), {
    ok: true, data: { ...unavailable, reason: "unsupported_attempt" },
  });
  console.log("ML contract passed. Service healthy, scoring unavailable.");
}

check().catch(() => {
  console.error("ML contract failed. Check service availability, configuration and API version.");
  process.exitCode = 1;
});
