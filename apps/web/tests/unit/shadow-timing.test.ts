import { expect, it } from "vitest";
import { summarizeShadow } from "@/lib/ci/shadow-timing";

function entry(lead: number, conclusion = "SUCCESS") {
  return { cutoff: new Date(0), decision: { readyAt: new Date(100),
    outcome: { firstJobAt: new Date(100 + lead), observedAt: new Date(6000), conclusion } } };
}

it("measures from readiness and counts both sides of the uncertainty band", () => {
  expect(summarizeShadow([entry(1001), entry(1000), entry(0), entry(-1000, "FAILURE"),
    entry(-1001, "TIMED_OUT")])).toEqual({
    snapshots: 5, unmarked: 0, pending: 0, inconsistent: 0, success: 3, failure: 1, excluded: 1,
    measured: 5, aheadOver1s: 1, within1s: 3, behindOver1s: 1,
    minLeadMs: -1001, maxLeadMs: 1001, maxCutoffToReadyMs: 100,
  });
});

it("does not turn missing, pending or out-of-order observations into measurements", () => {
  expect(summarizeShadow([{ cutoff: new Date(0), decision: null },
    { cutoff: new Date(0), decision: { readyAt: new Date(1), outcome: null } },
    entry(8000), { ...entry(30), cutoff: new Date(200) }])).toMatchObject({
    unmarked: 1, pending: 1, inconsistent: 2, measured: 0, minLeadMs: null, maxLeadMs: null,
  });
});
