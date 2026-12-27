# Acceptance Matrix — P0.5.6 Security Acceptance (Reconciled)

**Date:** 2026-12-27  
**Reviewer:** independent QA/Security (code/docs/artifact review only)  
**Legend:** PASS = evidenced; PASS (code) = code review only; PASS (offline test exists) = test exists but not re-run / not real Upstash; REPORTED BUT NOT VERIFIED = claim without artifact; FAIL = not accepted.

## A) Evidence separation

| Evidence type | Included artifacts | Not mixed with |
|---|---|---|
| Playwright E2E | `docs/TESTING.md` historical note (P0.1.1: 5/5 + 5/5), Playwright specs exist | Runner smoke, real Upstash smoke |
| Evaluation Runner smoke | `tests/evaluations/independent/reports/smoke-live-2026-12-27T15-*.json/md` | Playwright E2E, real Upstash smoke |
| Real Upstash smoke | **None found** | — |

## B) Criteria

| ID | Acceptance criterion | Evidence | Result | Notes / severity |
|---|---|---|---|---|
| SEC-01-A | Trusted IP headers used on Vercel | `budget-guard.getClientBudgetKey`, `rate-limit.getClientRateLimitKey`: trust on `VERCEL`/`VERCEL_ENV` or `TRUST_PROXY_HEADERS=true`; prefer `x-real-ip`, then valid `x-forwarded-for` | PASS (code) | OK for Vercel. |
| SEC-01-B | IP spoofing protection | Local/dev ignores forwarded headers (`local` bucket); IP validation; malformed => `unknown` | PASS (code) | Outside Vercel + `TRUST_PROXY_HEADERS=true` needs trusted proxy (B4/P2 doc gap). |
| SEC-01-C | SEC-01 unit coverage present | `tests/unit/budget-guard.test.ts` SEC-01 cases | PASS (offline test exists) | Not re-run. |
| SEC-03-A | Dynamic token reservation | `estimateReservedTokens()` uses transcript length/charset heuristic + prompt overhead + output reserve + floor | PASS (code) | Conservative heuristic. |
| SEC-03-B | Reserve corresponds to max output tokens | Defaults align: `AI_RESERVED_OUTPUT_TOKENS=4096`, `LLM_MAX_OUTPUT_TOKENS=4096`; `.env.example` requires reserve >= max output | PASS (code/config default) | No runtime enforcement (B3/P2). |
| SEC-03-C | Fallback-aware reservation | `analyze-handler.ts` doubles estimate when fallback configured | PASS (code) | Reviewed in P0.4-H fallback audit (`QA_REPORT_P0.4H_FALLBACK_SECURITY.md`): doubled before provider call; CONDITIONAL GO (add regression test for 402 no-fallback / wiring). |
| SEC-03-D | SEC-03 unit coverage present | `tests/unit/budget-guard.test.ts` dynamic estimate test | PASS (offline test exists) | Not re-run. |
| PROT-01 | Redis/Upstash rate limits | Upstash Lua `reserveScript`: IP minute/day + global day counters | PASS (code) | Real Upstash smoke: REPORTED BUT NOT VERIFIED. |
| PROT-02 | Global daily request/token budget | Global day counter + `mb:budget:day` token reservation in Lua/memory stores | PASS (code) | `AI_DAILY_TOKEN_BUDGET` code default `0` (B2/P1 prod config). |
| PROT-03 | Concurrency limit | `mb:conc` ZSET lease + max concurrent check | PASS (code) | Real Upstash evidence missing. |
| PROT-04 | Circuit breaker | Failure window/threshold/open TTL; opens on error/timeout/rate_limit; success decays | PASS (code) | Real Upstash evidence missing. |
| PROT-05 | Kill switch | `AI_REQUESTS_ENABLED=false` => disabled | PASS (code) | Safe 503 mapping. |
| PROT-06 | Fail-closed on Redis unavailable/misconfig | `FailClosedStore` for prod missing Upstash; Upstash errors => `backend_unavailable`; handler catch maps to 503 | PASS (code) | Real Upstash unavailable smoke missing. |
| PROT-07 | No transcript/key leakage in logs | `logger.ts` metadata only; handler no body; safe error mapping | PASS (code review) | — |
| TEST-01 | Budget exhaustion test checks tokens (not request count) | `budget-guard.test.ts`: request limits=10, token budget=5000, reserve floor=3000; 2nd reserve blocked (`rate_limit_global_day`) | PASS (offline test exists) | Confirms token-reservation exhaustion; reason string is semantically shared with global day limit (minor ambiguity). Not real Upstash. |
| EVID-01 | P0.5.5 Playwright E2E 5/5 PASS | `docs/TESTING.md` has P0.1.1 5/5+5/5; no P0.5.5-specific artifact | REPORTED BUT NOT VERIFIED (for P0.5.5) | Historical E2E evidence exists but not tied to P0.5.5. |
| EVID-02 | Real Upstash smoke (20 commands, reserve/concurrency/lease/release/budget exhaustion) | No artifact/log/report found | REPORTED BUT NOT VERIFIED | P1 acceptance evidence blocker. |
| EVID-03 | Stable runner smoke 5/5 PASS | 15:16:27 FAIL 5/5 timeout; 15:17:20 PASS 5/5; 15:18:38 PASS 4/5 FAIL (A-006); 15:21:36 PASS 4/5 FAIL (A-006, latest) | FAIL (not stable) | A-006 is quality extraction issue, NOT security. Run was runner live HTTP to localhost:3200; backend LLM mode not recorded (mock/real NOT VERIFIED). |
| DOC-01 | Production checklist retained | §8 in QA report | PASS | — |
| DOC-02 | B2/B3/B4 retained | §7 in QA report | PASS | — |

## Overall

- **Code-level security:** PASS/CONDITIONAL (SEC-01/SEC-03 fixed in code; protections present).
- **P0.5.5 execution evidence:** REPORTED BUT NOT VERIFIED (no P0.5.5-specific artifacts).
- **Production acceptance:** **CONDITIONAL GO** pending real Upstash smoke + stable final 5/5 evidence + prod env configuration.
- **Fallback (P0.4-H):** independent security review completed — **CONDITIONAL GO** (see `QA_REPORT_P0.4H_FALLBACK_SECURITY.md`; 402 no-fallback confirmed by code, but missing explicit regression test).