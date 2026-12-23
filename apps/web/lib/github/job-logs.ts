import "server-only";

import { get } from "node:https";
import type { IncomingMessage } from "node:http";
import { scanLog } from "@/lib/ci/log-signals";

const maxBytes = 512 * 1024;
const storage = /^(?:productionresultssa\d+\.blob\.core\.windows\.net|results-receiver\.actions\.githubusercontent\.com|pipelines\.actions\.githubusercontent\.com)$/;

function destination(location: string) {
  const url = new URL(location);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash ||
      !storage.test(url.hostname)) throw new Error("Unsupported log location");
  return url;
}

// Bypass framework fetch instrumentation for the signed URL. No GitHub
// headers, cookies or automatic redirects on the storage request.
async function download(url: URL, signal: AbortSignal) {
  const response = await new Promise<IncomingMessage>((resolve, reject) => {
    get(url, { signal, headers: { "Accept-Encoding": "identity" } }, resolve).once("error", reject);
  });
  try {
    const encoding = response.headers["content-encoding"];
    if (response.statusCode !== 200 || (encoding && encoding !== "identity") ||
        Number(response.headers["content-length"]) > maxBytes) return null;
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > maxBytes) return null;
      chunks.push(chunk);
    }
    if (!size || !response.complete) return null;
    const text = new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks, size));
    return text.includes("\0") ? null : scanLog(text);
  } finally {
    response.destroy();
  }
}

export async function readJobSignals(fullName: string, jobId: string, headers: HeadersInit) {
  const unavailable = { status: "unavailable" } as const;
  if (!/^[\w-]+\/[\w.-]+$/.test(fullName) || [".", ".."].includes(fullName.split("/")[1]) ||
      !/^[1-9]\d{0,19}$/.test(jobId)) return unavailable;
  const signal = AbortSignal.timeout(10_000);
  try {
    const response = await fetch("https://api.github.com/repos/" + fullName + "/actions/jobs/" + jobId + "/logs", {
      headers, redirect: "manual", cache: "no-store", signal,
    });
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (response.status !== 302 || !location) return unavailable;
    return await download(destination(location), signal) ?? unavailable;
  } catch {
    // Provider errors may contain the signed URL. Never log or propagate them.
    return unavailable;
  }
}
