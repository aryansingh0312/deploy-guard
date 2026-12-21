type Entry = {
  cutoff: Date;
  decision: {
    readyAt: Date;
    outcome: { firstJobAt: Date; conclusion: string; observedAt: Date } | null;
  } | null;
};

// One second is a reporting band for whole-second provider timestamps.
// It does not bound clock skew or establish real prediction eligibility.
export function summarizeShadow(entries: Entry[]) {
  const leads: number[] = [];
  const delays: number[] = [];
  const counts = { unmarked: 0, pending: 0, inconsistent: 0, success: 0, failure: 0, excluded: 0 };
  for (const { cutoff, decision } of entries) {
    if (!decision) { counts.unmarked++; continue; }
    const { readyAt, outcome } = decision;
    if (!outcome) { counts.pending++; continue; }
    if (readyAt < cutoff || outcome.observedAt < readyAt || outcome.firstJobAt > outcome.observedAt) {
      counts.inconsistent++;
      continue;
    }
    delays.push(readyAt.getTime() - cutoff.getTime());
    leads.push(outcome.firstJobAt.getTime() - readyAt.getTime());
    if (outcome.conclusion === "SUCCESS") counts.success++;
    else if (outcome.conclusion === "FAILURE") counts.failure++;
    else counts.excluded++;
  }
  return {
    snapshots: entries.length, ...counts, measured: leads.length,
    aheadOver1s: leads.filter(ms => ms > 1000).length,
    within1s: leads.filter(ms => Math.abs(ms) <= 1000).length,
    behindOver1s: leads.filter(ms => ms < -1000).length,
    minLeadMs: leads.length ? Math.min(...leads) : null,
    maxLeadMs: leads.length ? Math.max(...leads) : null,
    maxCutoffToReadyMs: delays.length ? Math.max(...delays) : null,
  };
}
