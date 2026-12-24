import "server-only";

const patterns = [
  ["typescript_error", /\berror TS\d{4,5}:/i],
  ["failed_tests", /\b(?:Tests?:\s+[1-9]\d* failed|[1-9]\d* failed\b.{0,120}\bpassed|AssertionError:)/i],
  ["dependency_resolution", /\b(?:npm (?:ERR!|error) code ERESOLVE|ERR_PNPM_NO_MATCHING_VERSION)\b/i],
  ["permission_denied", /\b(?:permission denied|resource not accessible by integration)\b/i],
  ["process_exit", /\bProcess completed with exit code [1-9]\d*\b/i],
] as const;

type Signal = { line: number; code: typeof patterns[number][0] };
const maxSignals = 12;
const maxLines = 10000;
const maxLineLength = 4096;
// Underscores count as word characters, so a word boundary misses DB_PASSWORD.
const credentialField = /_(?:authorization|bearer|password|passwd|secret|token|api[_-]?key|cookie|credentials)["']?\s*:/i;
const sensitive = /(?:\b(?:authorization|bearer|password|passwd|secret|token|api[_-]?key|cookie|credentials)\b|::add-mask::|(?:gh[pousr]_|github_pat_|AKIA|ASIA|sk-)[\w-]+|\b[a-z_][\w.-]{0,127}\s*=|:\/\/)/i;
const color = new RegExp(String.fromCharCode(27) + "\\[[0-9;]*m", "g");
const instruction = /(?:ignore|disregard|override|previous instructions|system prompt|reveal|exfiltrate|<\|(?:system|assistant)|::(?:set-output|set-env|add-path)::)/i;

// Drop entire suspect lines. Even unmatched secrets cannot become output text:
// the only values derived from the log are positions and closed signal codes.
export function scanLog(text: string) {
  const signals: Signal[] = [];
  const lines = text.split(/\r\n?|\n/, maxLines + 1);
  let partial = lines.length > maxLines;
  let privateKey = false;
  let environment = false;
  for (let i = 0; i < Math.min(lines.length, maxLines); i++) {
    const raw = lines[i];
    if (raw.length > maxLineLength) {
      partial = true;
      continue;
    }
    const line = raw.replace(color, "")
      .replace(/^\d{4}-\d\d-\d\dT[\d:.]+Z\s+/, "");
    if (/-----BEGIN .*PRIVATE KEY-----/.test(line)) privateKey = true;
    if (privateKey) {
      if (/-----END .*PRIVATE KEY-----/.test(line)) privateKey = false;
      continue;
    }
    if (/^\s*env:\s*$/i.test(line)) environment = true;
    if (environment) {
      if (/##\[endgroup\]/i.test(line)) environment = false;
      continue;
    }
    if (credentialField.test(line) || sensitive.test(line) || instruction.test(line)) continue;
    const match = patterns.find(([, pattern]) => pattern.test(line));
    if (!match) continue;
    if (signals.length === maxSignals) {
      partial = true;
      break;
    }
    signals.push({ line: i + 1, code: match[0] });
  }
  return { status: partial ? "partial" as const : "scanned" as const, signals };
}
