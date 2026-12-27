# P0.4-H — Independent Fallback Security Review

**Date:** 2026-12-27  
**Reviewer mode:** independent, read-only audit (no backend fixes, no external LLM/Redis calls, no paid API, no branch/worktree/commit/push/deploy)  
**Project:** `C:\hp\github\meetingbrief-ai`  
**Scope:** P0.4-H SuperToken integration + DeepSeek fallback (`supertoken -> dahl`), security/containment review.

## 1) Evidence (separated)

| Evidence type | What was used | What it proves | What it does NOT prove |
|---|---|---|---|
| Code review | `src/lib/server/llm/{fallback,config,factory,errors,openai-compatible,gemini}.ts`, `src/lib/server/http/{analyze-handler,budget-guard,api-errors,logger}.ts`, `src/lib/server/analysis/analyze-meeting.ts` | Actual control flow, error mapping, budget/circuit/lease behavior | Real provider behavior, real Upstash behavior, production env |
| Existing offline tests (reviewed) | `tests/unit/fallback-provider.test.ts`, `tests/unit/llm-config-fallback.test.ts`, `tests/integration/analyze-route-fallback.test.ts` | Declared offline scenarios pass in repo | Real provider/Redis, uncovered scenarios |
| Targeted local test run (offline) | `npx vitest run tests/unit/fallback-provider.test.ts tests/unit/llm-config-fallback.test.ts --reporter=verbose`; `npx vitest run --config vitest.integration.config.ts tests/integration/analyze-route-fallback.test.ts --reporter=verbose` | Same 3 fallback-related files passed locally (13 unit + 4 integration = 17 tests) | No external API/Redis calls were made; not full regression |

## 2) Audit checklist

| Check | Result | Evidence / notes |
|---|---|---|
| Max 1 reserve attempt | PASS | `createFallbackLLMProvider` tries `primary` once; only on eligible error tries `fallback` once; returns fallback result/error (`fallback.ts:52-63`). No loop/recursion. |
| No cycles | PASS | Only two concrete providers; no retry around fallback; fallback error is rethrown (`fallback.ts:62-71`). |
| Single overall timeout | PASS (with nuance) | Wrapper creates one `AbortController` + one timer for `totalTimeoutMs` and passes same signal to both attempts (`fallback.ts:38-47,53,62`). Factory sets `totalTimeoutMs: runtime.primary.timeoutMs` (`factory.ts:27-31`). **Nuance:** provider adapters also enforce their own per-attempt `config.timeoutMs`; with equal total/primary timeout, a slow primary can leave little/no budget for fallback (wrapper skips when `remainingMs() <= 0`). Reliability tradeoff, not a security leak/cycle. |
| Budget reserved for both attempts | PASS | Handler computes base estimate after transcript validation, then doubles when `LLM_FALLBACK_PROVIDER` is configured (`analyze-handler.ts:159-166`). Reserve happens before provider call (`analyze-handler.ts:162-205`). |
| Circuit breaker interaction | PASS (nuance) | Budget guard opens circuit on released outcomes `error/timeout/rate_limit` (`budget-guard.ts` Memory/Upstash release paths). Handler releases once per request after final mapped outcome (`analyze-handler.ts:213-227`). **Nuance:** primary 429/503 recovered by successful fallback is released as `success` => no circuit-breaker failure recorded for primary degradation. Acceptable for request accounting; hides primary instability from circuit signal. |
| Concurrency lease release correctness | PASS | Reserve returns lease reservation; handler releases on success and on mapped error path; budget guard release is idempotent (`released` guard) and swallows release-store errors (lease TTL remains safety net) (`budget-guard.ts`, `analyze-handler.ts:213-227`). |
| No key/transcript leaks | PASS (code review) | No provider/API keys logged. Logger records metadata only (`logger.ts`), handler passes no transcript/body. LLM errors are generic (`LLMError` message `LLM provider error: <kind>`). API mapping returns safe messages (`api-errors.ts`). Fallback has no logging. Provider sends key only in auth header to configured endpoint. |
| Fallback only for temporary provider 429/503 | PASS | Eligibility is exactly `error instanceof LLMError && (error.providerStatus === 429 || error.providerStatus === 503)` (`fallback.ts:4-8`). |
| No fallback on 401/403/402 | PASS | OpenAI-compatible/Gemini map 401/403/402/other non-mapped statuses to `LLMError("unavailable", { providerStatus: status })` (`openai-compatible.ts:35-36`, `gemini.ts:67`). Since status is not 429/503, fallback is not eligible. |
| No fallback on config/validation/Redis/kill switch/internal limits | PASS | Config errors: `LLMError("configuration")` (no 429/503 providerStatus). Validation/shape/origin/body errors: `ApiError` before provider call. Budget guard denies (kill switch/rate limit/circuit/concurrency/backend unavailable/invalid config) before provider call (`analyze-handler.ts:100-200`). Analysis validation/JSON parse errors are `AnalysisValidationError`/`LLMError("invalid_response")` not eligible. |
| SuperToken 402 -> 503 does NOT trigger fallback | PASS | 402 is mapped by provider adapter to `unavailable` with `providerStatus: 402` (not 429/503) => fallback wrapper will not fall back; handler/API maps to 503 `PROVIDER_UNAVAILABLE`. This matches observed live behavior in learning journal (SuperToken 402 became 503). |

## 3) Error-classification evidence (key cases)

| Input condition | Internal error | Fallback? | External API outcome |
|---|---|---|---|
| Provider HTTP 429 | `LLMError(rate_limit, 429)` | YES | fallback attempted; if fallback ok => 200; if fails => mapped fallback error |
| Provider HTTP 503 | `LLMError(unavailable, 503)` | YES | same as above |
| Provider HTTP 402 (SuperToken quota/payment) | `LLMError(unavailable, 402)` | NO | 503 `PROVIDER_UNAVAILABLE` |
| Provider HTTP 401/403 | `LLMError(unavailable, 401/403)` | NO | 503 `PROVIDER_UNAVAILABLE` |
| Provider HTTP 500/502 | `LLMError(unavailable, 500/502)` | NO | 503 `PROVIDER_UNAVAILABLE` |
| Provider HTTP 504 | `LLMError(timeout, 504)` | NO | 504 `PROVIDER_TIMEOUT` |
| Provider HTTP 413/422 | `LLMError(input_too_large/invalid_response, ...)` | NO | 413 / 502 mapped |
| Config invalid/missing key | `LLMError(configuration)` | NO | 503 `PROVIDER_UNAVAILABLE` (or thrown during config/provider setup) |
| AI JSON/schema/evidence invalid | `LLMError(invalid_response)` / `AnalysisValidationError` | NO | 502 `INVALID_AI_RESPONSE` |
| Redis/budget backend unavailable | `ApiError` / budget decision before provider | NO (provider not called) | 503 `PROVIDER_UNAVAILABLE` |
| Kill switch / circuit / rate/concurrency / invalid budget config | budget decision / `ApiError` before provider | NO (provider not called) | 503/429 mapped |

## 4) Existing tests reviewed

### `tests/unit/fallback-provider.test.ts` (8 tests) — PASS locally
Covers: eligibility helper (429/503 true; 500/504 false), primary success, fallback on 429, fallback on 503, no fallback on 401, no retry when fallback fails, overall timeout, safe error message has no key names.

### `tests/unit/llm-config-fallback.test.ts` (5 tests) — PASS locally
Covers: supertoken primary config, dahl config, supertoken+dahl fallback config, reject same provider fallback, reject missing fallback key.

### `tests/integration/analyze-route-fallback.test.ts` (4 tests) — PASS locally
Covers: primary 503 -> fallback success (200), primary 429 + fallback 503 -> safe 503, invalid AI response -> 502 with no secret leak, budget exhausted -> 429 and provider not called.

## 5) Gaps / not-covered scenarios (test gaps)

| Gap | Severity | Why it matters |
|---|---|---|
| No explicit test for **402 does not trigger fallback** | P1 (test gap) | Directly requested risk; SuperToken real behavior was 402. Current code is safe by review, but no regression test. |
| No explicit tests for 403/500/502/504 no-fallback | P2 | Confirms boundary of "only 429/503". |
| No test for config/invalid_response/timeout(non-504-timeout kind) non-fallback | P2 | Defensive regression coverage. |
| No test for "primary eligible failure but remaining overall timeout exhausted before fallback" | P2 | Confirms no late fallback after budgeted time is gone. |
| No handler/factory test proving reservation is doubled when fallback configured | P2 | Current evidence is code review only. |
| No test for factory wiring (`createLLMProviderFromEnv` returns fallback wrapper, totalTimeoutMs=primary timeout) | P2 | Integration wiring risk. |
| No test for external abort signal propagation through fallback wrapper | P3 | Abort behavior is implemented but untested. |
| No test for non-LLMError thrown by primary (should not fallback) | P3 | Defensive case. |
| No test for circuit-breaker outcome semantics when fallback succeeds after primary 429/503 | P3 | Observability/behavior nuance. |

## 6) Findings

### F-01 — 402 is safely non-fallback, but blocks SuperToken quota failover (known product limitation)
- **Severity:** P2 (product/availability), not a security defect.
- **Evidence:** provider mapping makes 402 `unavailable` non-429/503; fallback skips; handler returns 503.
- **Security impact:** none (prevents wrong failover). **Availability impact:** SuperToken quota/payment 402 will not use Dahl fallback.

### F-02 — Overall fallback timeout equals primary timeout
- **Severity:** P2 (reliability).
- **Evidence:** `factory.ts` passes `totalTimeoutMs: runtime.primary.timeoutMs`; wrapper uses single total timer.
- **Impact:** fallback may be starved after slow primary failure.

### F-03 — Circuit breaker does not count primary failure when fallback succeeds
- **Severity:** P3 (observability/protection nuance).
- **Evidence:** handler releases once with final outcome; successful request releases `success`.
- **Impact:** degraded primary may not open circuit.

### F-04 — Missing regression test for 402 no-fallback
- **Severity:** P1 test gap.
- **Evidence:** no existing test asserts 402 case.
- **Impact:** future refactor could accidentally make 402 eligible.

## 7) Verdict

**VERDICT: CONDITIONAL GO** (for P0.4-H fallback security containment).

- Required security properties are satisfied by code review: one fallback attempt, no cycles, only 429/503 provider-status trigger, no fallback on 402/401/403/config/validation/Redis/kill switch/internal limits, no secret/transcript leakage in reviewed paths, budget reservation doubled for fallback, lease release present.
- Main blocker to a clean GO is evidence gap, not an observed security bug: missing explicit regression test for the 402 no-fallback case (and a few boundary cases).
- Operational/product caveats remain: 402 quota exhaustion will not fail over; total timeout may starve fallback; primary degradation can be masked when fallback succeeds.

## 8) Recommended next actions (no backend changes made)

1. Add offline regression tests for: 402/403/500/502/504 no-fallback; primary 429 then remaining-time exhausted => timeout/no fallback call.
2. Add handler/factory tests proving fallback reservation doubling and wrapper wiring.
3. Consider (product decision) whether 402 quota exhaustion should be treated as fallback-eligible; if changed, update security review and tests.
4. Re-run full offline regression (`lint/typecheck/unit/integration/build`) before release decision (not executed here beyond targeted fallback tests).

*Independent review only. No production/real-provider/real-Upstash proof.*
