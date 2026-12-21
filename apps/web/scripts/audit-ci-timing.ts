import "dotenv/config";
import { prisma } from "../lib/prisma";
import { measureTiming } from "../lib/ci/timing";
import { summarizeShadow } from "../lib/ci/shadow-timing";
import { shadowVersion, smokeRepository as fullName } from "../lib/dal/shadow";


// Public smoke fixture only. This operator script never sends an installation token.
async function read(path: string): Promise<unknown> {
  const response = await fetch("https://api.github.com/repos/" + fullName + path, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "DeployGuard-timing",
      "X-GitHub-Api-Version": "2026-03-10" },
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error("Unable to verify timing");
  return response.json();
}

async function audit() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || url.port !== "5433" || url.pathname !== "/deployguard") {
    throw new Error("Unexpected target");
  }
  const rows = await prisma.$transaction(async tx => {
    await tx.$executeRaw`SET TRANSACTION READ ONLY`;
    const repos = await tx.repository.findMany({
      where: { fullName: { equals: fullName, mode: "insensitive" }, isPrivate: false,
        githubInstallation: { status: "ACTIVE", accountType: "USER" } },
      select: { id: true, workspaceId: true, githubId: true,
        githubInstallation: { select: { installationId: true } } }, take: 2,
    });
    const repo = repos[0];
    if (repos.length !== 1 || !repo.githubInstallation) throw new Error("Missing smoke repository");
    if (process.argv.includes("--shadow")) {
      const records = await tx.featureSnapshot.findMany({
        where: { repositoryId: repo.id, repository: { workspaceId: repo.workspaceId }, attempt: 1, schemaVersion: 1 },
        orderBy: [{ cutoff: "desc" }, { id: "desc" }], take: 100,
        select: { cutoff: true, assessment: { select: { shadow: { select: {
          readyAt: true, version: true,
          outcome: { select: { firstJobAt: true, observedAt: true, conclusion: true } },
        } } } } },
      });
      const entries = records.map(({ cutoff, assessment }) => ({
        cutoff, decision: assessment?.shadow?.version === shadowVersion ? assessment.shadow : null,
      }));
      console.log(JSON.stringify({ shadowVersion, ...summarizeShadow(entries) }, null, 2));
      return null;
    }
    const snapshots = await tx.featureSnapshot.findMany({
      where: { repositoryId: repo.id, repository: { workspaceId: repo.workspaceId }, attempt: 1, schemaVersion: 1 },
      orderBy: [{ cutoff: "desc" }, { id: "desc" }], take: 20,
      select: { githubRunId: true, workflowId: true, headSha: true, trigger: true, cutoff: true,
        evidenceDelivery: true, pullNumber: true, pullBaseSha: true, pullHeadSha: true },
    });
    const receipts = await tx.webhookDelivery.findMany({
      where: { repositoryId: repo.id, installationId: repo.githubInstallation.installationId,
        event: "pull_request", action: { in: ["opened", "reopened", "synchronize"] },
        deliveryId: { in: snapshots.flatMap(s => s.evidenceDelivery ? [s.evidenceDelivery] : []) } },
      select: { deliveryId: true, receivedAt: true, pullNumber: true, pullHeadSha: true, pullBaseSha: true },
    });
    return snapshots.map(s => ({
      ...s, githubId: repo.githubId,
      prReceipt: receipts.find(r => r.deliveryId === s.evidenceDelivery && r.pullNumber === s.pullNumber &&
        r.pullHeadSha === s.headSha && r.pullHeadSha === s.pullHeadSha &&
        r.pullBaseSha !== null && r.pullBaseSha === s.pullBaseSha)?.receivedAt ?? null,
    }));
  }, { isolationLevel: "RepeatableRead" });

  if (!rows) return;
  const measurements = [];
  for (const row of rows) {
    if (!/^[1-9]\d*$/.test(row.githubRunId)) continue;
    const base = "/actions/runs/" + row.githubRunId + "/attempts/1";
    const sample = measureTiming(row, await read(base), await read(base + "/jobs?per_page=100"));
    if (sample) measurements.push(sample);
  }
  const summary = (values: (number | null)[]) => {
    const known = values.filter(value => value !== null);
    return { observed: known.length, positive: known.filter(ms => ms > 0).length,
      minMs: known.length ? Math.min(...known) : null, maxMs: known.length ? Math.max(...known) : null };
  };
  console.log(JSON.stringify({
    snapshots: rows.length, unverified: rows.length - measurements.length,
    requestToRun: summary(measurements.map(m => m.requestToRunMs)),
    requestToFirstJob: summary(measurements.map(m => m.requestToJobMs)),
    requestToFirstRecordedStep: summary(measurements.map(m => m.requestToStepMs)),
    linkedPrToRequest: summary(measurements.map(m => m.prToRequestMs)),
    linkedPrToRun: summary(measurements.map(m => m.prToRunMs)),
    linkedPrToFirstJob: summary(measurements.map(m => m.prToJobMs)),
  }, null, 2));
}

audit().catch(() => {
  console.error("Timing audit failed. Check the local development database, public binding and GitHub API availability.");
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
