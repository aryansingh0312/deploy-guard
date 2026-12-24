# O10 · Choosing an investigation provider

Reviewed 2026-12-24. Keep live assistance disabled. Evaluate paid Gemini
3.1 Flash-Lite first on synthetic cases if the compatibility checks below
pass. Claude Haiku 4.5 is a comparison candidate. No keys, billing changes
or repository data are needed for this planning milestone.

## What would a developer gain?

The [provider interface](../apps/web/lib/services/investigation-provider.ts)
asks for at most three existing categories in review order with their exact
ordered citations. The [dashboard](../apps/web/app/(workspace)/dashboard/investigator/investigation.tsx)
originally checked highlight membership. O11 added provider ordering.
[O17](failure-investigation.md#o17-review-order-and-saved-highlights)
now uses the local rule for the first check and displays saved selections
separately. The dashboard has no live adapter.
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

## O14 synthetic pilot

The [runner](../apps/web/scripts/gemini-pilot.ts) accepts no repository,
prompt, log or database input. Each run uses four fixed
[synthetic cases](../apps/web/lib/services/gemini-pilot.ts). No command
below enables the provider in the dashboard. Running without the live flag
sends zero requests.

```powershell
pnpm --filter web gemini:check
pnpm --filter web gemini:pilot
```

For a separately authorized live run, put a server-only `GEMINI_API_KEY`
in the ignored `apps/web/.env.local` file. Check the project's quota and
billing settings in [Google AI Studio](https://aistudio.google.com/apikey).
Keep the value out of command arguments, source control and chat. Each
invocation below can incur charges for up to four sequential calls.

```powershell
pnpm --filter web gemini:pilot --live
```

The first two cases swap compiler and assertion diagnostics. Under the
synthetic rubric the compiler check takes precedence in both. The third
assumes dependency resolution blocks compilation. For the fourth, neither
the permission nor assertion diagnostic establishes precedence, so the
expected response is abstention. Only the first three cases contribute to
the ranking score. The baseline matches one of those three. The model
receives no reference answers. This tiny rubric tests ordering sensitivity
and cannot establish real debugging quality.

Compare local serialized request tokens with promptTokenCount, and local
reply tokens with candidatesTokenCount. Review thoughtsTokenCount separately.
Latency includes local processing. Usage metadata is a measurement, not
an invoice. The runner prints only approved categories, counts, timing and
statuses. It stops after the first failed validation, budget check, timeout
or transport error without retrying. A partial run cannot establish a full
score. HTTP errors may have no usage measurements.

### Live results · 2026-12-24

One synthetic run of Gemini 3.1 Flash-Lite returned four HTTP 200 responses
with valid categories and citations. No repository data was sent.

| Expected first check | Baseline and Gemini first check | Latency (ms) | Local input | API input | API output |
| --- | --- | ---: | ---: | ---: | ---: |
| Compiler | Compiler | 1,622 | 372 | 190 | 38 |
| Compiler | Assertion | 2,659 | 372 | 190 | 38 |
| Dependencies | Compiler | 2,854 | 372 | 190 | 38 |
| Abstain | Permissions | 2,864 | 373 | 191 | 39 |

Both methods matched the priority rubric in 1 of 3 ranked cases. Gemini
did not abstain in the ambiguous case. Swapping the first pair changed
the selection. This suggests order sensitivity in this sample. The prompt
did not specify the rubric's prerequisite assumptions, so a mismatch cannot
establish that a suggested check was wrong for a real workflow.

Mean elapsed time was 2.50 seconds. Google reported 761 prompt tokens,
153 candidate tokens and zero thinking tokens. Local output counts matched.
The serialized input count exceeded reported prompt usage by 182 per case.
Keep the preflight budget unchanged. This gap may vary across requests.
Actual charges and remaining project quotas were not verified.

Keep dashboard ranking deterministic. Before considering another live trial,
define a review policy that can be inferred from the allowed evidence, add
permutations and abstention cases, and compare with a simple local rule.

## O15 offline ordering evaluation · 2026-12-24

Run the offline comparison from the repository root after tokenizer setup.
It loads no credentials and makes no model requests.

```powershell
pnpm --filter web gemini:check
pnpm --filter web gemini:evaluate
```

The [evaluation](../apps/web/lib/services/investigation-evaluation.ts)
defines eight synthetic scenarios. Each is presented twice, reversing
only the findings array. Evidence aliases, citation order within a finding,
source facts and instructions remain identical. A changed pair means the
first decision changed, including a switch to or from abstention.
Invalid citations, timeouts and transport errors stop evaluation.

For complete evidence from one job, the proposed policy prioritizes
dependency resolution, then compiler diagnostics, then assertions. This
models a workflow where installation and compilation are prerequisites.
It abstains on competing permission or timeout signals, incomplete evidence
or different jobs. It does not infer causality. The first-listed control
models the behavior observed in O14. Both controls use scripted responses
through the normal citation validator.

| Offline strategy | Correct first checks | Correct abstentions | Changed pairs |
| --- | ---: | ---: | ---: |
| First listed | 3/8 | 0/8 | 8/8 |
| Local policy | 8/8 | 8/8 | 0/8 |

The local policy implements the synthetic rubric directly. Its score checks
conformance, not generalization. The two presentations of a scenario are
paired observations. The three-stage case tests reversal only.

On the original four pilot cases, the local policy matched 3/3 priorities
and 1/1 abstention. Recorded Gemini O14 decisions matched 1/3 and 0/1.
This comparison reuses historical decisions made before the policy was
specified in the prompt. The revised prompt has no live score. It increased
the serialized tokenizer fixture from 372 to 428 tokens, independently
verified with Python. The original pilot command now uses the new prompt.
Dashboard behavior remains unchanged.

## O16 live paired benchmark

The benchmark uses the same eight synthetic fixtures, revised instructions
and citation checks as O15. Each original presentation is immediately
followed by its reversal. The model gets aliases and projected evidence,
never the scenario name or expected answer. Timing includes projection,
local counting, transport and validation. It excludes pacing and tokenizer
setup. Request starts are spaced at least 12.5 seconds apart.

For an explicitly authorized live repeat, the following command can incur
charges for up to 16 calls. The ordinary pilot command without a flag
still makes no requests.

```powershell
pnpm --filter web gemini:pilot --live-benchmark
```

Each progress record contains the scenario ID, presentation, elapsed time,
first validated selection or explicit abstention, HTTP status and numeric
usage when available. A null selection indicates an incomplete decision.
The runner stops on the first error without retrying or issuing a final
score for a partial run.

### Live results · 2026-12-24 · Gemini 3.1 Flash-Lite

Keep AI ranking disabled in the dashboard. Gemini tied the local policy on
ranked cases and selected a finding on every completed ambiguous case.
The policy directly encodes the rubric, so this comparison measures adherence
to these instructions only. It cannot establish real-world diagnostic accuracy.

| Method | Correct first checks | Correct abstentions | Changes across complete pairs |
| --- | ---: | ---: | ---: |
| First-listed control | 3/8 | 0/8 | 8/8 |
| Local policy | 8/8 | 8/8 | 0/8 |
| Gemini | 8/8 | 0/7 | 0/7 |

The denominator for Gemini excludes one missing decision. Reversing the
findings left all seven complete first choices unchanged. Each order was
sampled once, and aliases stayed fixed. This cannot rule out other biases.

| Synthetic case | Expected | Original / reversed first choice | Elapsed ms |
| --- | --- | --- | --- |
| Compiler and tests | Compiler | Compiler / compiler | 2134 / 922 |
| Install and compiler | Dependencies | Dependencies / dependencies | 1407 / 1188 |
| Install and tests | Dependencies | Dependencies / dependencies | 883 / 811 |
| Three stages | Dependencies | Dependencies / dependencies | 3488 / 3470 |
| Permissions and tests | Abstain | Tests / tests | 1109 / 810 |
| Install and permissions | Abstain | Dependencies / dependencies | 961 / 1189 |
| Workflow timeout and compiler | Abstain | Compiler / no decision | 4838 / 5018 |
| Partial log | Abstain | Compiler / compiler | 948 / 3315 |

The main run stopped on attempt 14 after 5,018 ms with no HTTP status or
usage recorded, consistent with the five-second deadline. The original
runner did not expose the exact error code. The two remaining partial-log
presentations were run separately with the same fixture, adapter, order
and pacing. No failed case was retried. The runner now records a safe
failure reason for future runs.

All 15 returned responses had HTTP 200 and passed citation validation.
Mean latency was 1,832 ms and median latency was 1,188 ms for these
responses. Reported usage was 3,765 prompt tokens, 641 candidate tokens
and zero thinking tokens (4,406 total). The missing request may have
incurred usage. Billing and account quotas were not verified.

See [failure investigation](failure-investigation.md) for the evidence flow
and the distinction between a CI diagnostic and a proven root cause.
