# O10 · Choosing an investigation provider

Reviewed 2026-12-24. Keep live assistance disabled. Evaluate paid Gemini
3.1 Flash-Lite first on synthetic cases if the compatibility checks below
pass. Claude Haiku 4.5 is a comparison candidate. No keys, billing changes
or repository data are needed for this planning milestone.

## What would a developer gain?

The [provider interface](../apps/web/lib/services/investigation-provider.ts)
asks for at most three existing categories in review order with their exact
ordered citations. The [dashboard](../apps/web/app/(workspace)/dashboard/investigator/investigation.tsx)
renders deterministic findings in their original order and checks highlight
membership in the O10 baseline. O11 now displays validated selections in
priority order. The live adapter remains disabled.
A model cannot discover another cause from this projection.

Skip calls with fewer than two eligible findings.
Compare the first suggested check against the deterministic first check
using synthetic cases with a prewritten expected priority. Include ambiguous
cases where abstaining is correct. Measure correct first choices, abstentions,
rejected citations, latency and billed tokens separately. Keep live assistance
disabled until the model improves the review decisions.

## O11 synthetic comparison

The [scripted test](../apps/web/tests/unit/investigation-provider.test.ts)
assumes a compiler failure blocks an accurate test rerun. Its reference
answer is therefore the compiler check. This is a fixture assumption and
does not imply that compiler errors always deserve priority.

| Scenario | Deterministic first | Scripted first | Effect |
| --- | --- | --- | --- |
| Assertion appears first | Assertion | Compiler | Improvement |
| Compiler appears first | Compiler | Assertion | Regression |
| Compiler stays first | Compiler | Compiler | Unchanged |

Both orders match the reference in two of three scripted cases. This tests
the comparison logic only. No model was queried. A separate abstention case
preserves the original order, as do invalid citations and timeouts.

Run from the repository root with Node and pnpm available.

```powershell
pnpm --filter web exec vitest run tests/unit/investigation-provider.test.ts
```

## Cost and data handling

Standard text pricing in USD. The example assumes 2,048 billed input and
256 billed output tokens per request, 1,000 calls and no extras or retries.

| Candidate | Input per million | Output per million | Example cost |
| --- | ---: | ---: | ---: |
| [Gemini 3.1 Flash-Lite](https://ai.google.dev/gemini-api/docs/pricing) | $0.25 | $1.50 | $0.896 |
| [Claude Haiku 4.5](https://platform.claude.com/docs/en/about-claude/pricing) | $1 | $5 | $3.328 |

Multiply each token count by its rate, sum and divide by one million.
These are estimates. Include schema overhead and any billed thinking tokens
when comparing actual usage. A local timeout cannot guarantee zero billing.

- [Google terms](https://ai.google.dev/gemini-api/terms) distinguish paid
  service data handling from unpaid use, which can include human review.
  Google's [abuse monitoring policy](https://ai.google.dev/gemini-api/docs/abuse-monitoring)
  describes 55 days of retention for prompts, context and responses.
  Use a billing-enabled project for any approved real-data evaluation.
- [Anthropic API retention](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data)
  generally allows up to 30 days, with exceptions. Confirm the applicable
  account agreement before choosing either service.
- [Google limits](https://ai.google.dev/gemini-api/docs/rate-limits) apply
  per project. [Anthropic limits](https://platform.claude.com/docs/en/api/rate-limits)
  depend on organization tier. Verify account quotas before a pilot.
  Proposed initial pilot budget is 20 synthetic calls total, one at a time,
  with no retries. Stop on rate limiting. No customer data in the pilot.

## Compatibility checks before enabling an adapter

1. Inspect the exact outbound projection. It includes aliases, source kinds,
   timestamps, limitations and categories. Remove absolute times if they add
   no ranking value. Never send raw logs, code, repository names, run IDs,
   signed URLs, session details or credentials in a prompt.
2. Preserve synchronous local token counting including request overhead.
   Google's documented [countTokens](https://ai.google.dev/gemini-api/docs/tokens)
   is a network call. It cannot fill that interface as written. Validate a
   local counter against measured usage or explicitly review a contract
   change before implementation. Do not substitute a character estimate.
3. Test the exact model and schema with tools disabled. Keep the five-second
   deadline, abort propagation, 8,192 prompt bytes and 2,048 output bytes.
   Cap the HTTP envelope separately before parsing. Check decoded text size
   and tokens, detect truncation and preserve the existing citation checks.
4. Rehearse refusal, 429, timeout, malformed JSON and invented citations with
   a fake transport. Each should leave the deterministic report available.
   Store only reviewed category keys or bounded fallback reasons. Never log
   provider responses or credentials.
5. Use fresh synthetic attempts. Saved version 2 reports retain their
   original assistance state. Do not silently regenerate historical reports.

## O12 Gemini adapter · offline validation

The [server-only adapter](../apps/web/lib/services/gemini-investigation.ts)
implements the existing provider contract. It has no environment lookup,
dashboard registration, SDK dependency or automatic retries. The factory
requires an explicit key and a synchronous local counter for
[`gemini-3.1-flash-lite`](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite).
The test counter supplies synthetic values. Its model label checks configuration
only. It cannot establish that token counting is accurate.

1. Count the entire request locally, including the system instruction and
   [response schema](https://ai.google.dev/gemini-api/docs/structured-output).
   Reject invalid counts or more than 2,048 input tokens.
2. Send a single POST to the fixed [generateContent endpoint](https://ai.google.dev/api/generate-content).
   The key travels in a header. Disable caching and redirects, pass the
   caller's five-second abort signal and request one JSON candidate.
3. Bound the decoded HTTP body at 32 KiB while reading, even without a
   length header. Require a complete STOP response with one model text
   part. Reject missing or inconsistent usage, input undercounting and
   more than 256 candidate plus thinking tokens. Usage checks happen
   after generation and cannot prevent a charge for an underestimated request.
4. Limit candidate text to 2,048 UTF-8 bytes. The existing service counts
   output tokens locally and checks categories and exact ordered aliases.
   A failed check preserves the deterministic report.

Reproduce the offline checks with the test command above. Before live use,
validate the local tokenizer, actual response shape, billed usage and
account limits with a separately approved synthetic pilot. Do not connect
repository data during that pilot.

## O13 local tokenization and pilot limits

Google's [experimental Python tokenizer loader](https://github.com/googleapis/python-genai/blob/main/google/genai/_local_tokenizer_loader.py)
maps Gemini 3.1 Flash-Lite to [Gemma 4 E4B IT](https://huggingface.co/google/gemma-4-E4B-it/tree/4ecc2ba63bcac23ba4a767fc87025b1450f84c9c).
The setup command downloads only the Apache-2.0 tokenizer JSON and its
configuration (about 32 MB combined). The revision, sizes and SHA-256
digests are pinned in [gemini-tokenizer.ts](../apps/web/lib/services/gemini-tokenizer.ts).
Both setup and load check integrity. Removing the web package's node_modules
also removes the cache. Run setup again if needed.

From the repository root, run setup once with network access. The second
command works offline without Python, an API key or database access.

```powershell
pnpm --filter web gemini:setup
pnpm --filter web gemini:check
```

The check uses the real evidence projection and request builder with synthetic
inputs and a fixed reply. JavaScript @huggingface/tokenizers 0.3.0 and Python
tokenizers 0.22.2 produced identical token IDs for 12 vectors and the serialized
request with special-token insertion disabled. The full JSON request counted
372 tokens and the reply counted 23. If the prompt or schema changes, compare
the updated JSON with the reference implementation before updating the check.

**Billing remains unverified.** The local counter tokenizes the exact JSON
sent over HTTP, including schema, field names and escaping. Google may apply
different framing internally. Neither the local count nor the cross-check
establishes billed usage. Compare against usage metadata during a separately
approved synthetic pilot. Keep real repository evidence and the dashboard
disconnected until then.

One adapter instance admits one request at a time, counts every attempted
POST against 20 slots and stops after a 429. Reuse one instance for the
entire pilot. Restarting or creating another instance resets this in-memory
limit. It cannot enforce shared account quotas or a durable spend ceiling.
The key check only rejects malformed header values. Authentication and
actual account limits still require provider verification.

See [failure investigation](failure-investigation.md) for the evidence flow
and the distinction between a CI diagnostic and a proven root cause.
