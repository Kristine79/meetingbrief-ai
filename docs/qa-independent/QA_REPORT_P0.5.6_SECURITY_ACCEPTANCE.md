# P0.5.6 — Independent Security Acceptance Review (Reconciled)

**Date:** 2026-12-27  
**Reviewer mode:** independent, read-only (no app code changes, no external LLM calls, no deploy/push/branch/worktree)  
**Project:** `C:\hp\github\meetingbrief-ai`  
**Scope:** final security acceptance after P0.5.4–P0.5.5 fixes; P0.5.6.1 evidence reconciliation.

## 1) Evidence types (kept separate)

| Evidence type | What it proves | What it does NOT prove |
|---|---|---|
| **Playwright E2E** (`tests/e2e`, Chromium, mock mode per `docs/TESTING.md`) | Browser flow/UI + API happy/error handling with mock/fake LLM | Real LLM quality, real Upstash, production env, distributed limits |
| **Evaluation Runner smoke** (`tests/evaluations/independent/runner.js`, `smoke-live-*.json/md`) | HTTP contract/behavior against a running `/api/analyze` endpoint; runner marks "live" = real HTTP request made by runner | Real Upstash, Playwright UI flow, production deploy. Backend LLM mode (mock vs real) is **not recorded** in artifact unless separately documented |
| **Real Upstash smoke** (would be separate artifact/script/log showing real Upstash REST backend) | Distributed rate-limit/budget/concurrency/circuit/fail-closed behavior on real Upstash | UI/E2E, LLM output quality |

## 2) P0.5.5 reported claims — reconciliation

| P0.5.5 claim (reported by first coder) | Artifact/doc found in repo | Status |
|---|---|---|
| Playwright E2E: 5/5 PASS | `docs/TESTING.md` records P0.1.1 stabilization: “Два полных последовательных прогона E2E (чистый процесс): **5/5 PASS** и **5/5 PASS**”. No P0.5.5-specific Playwright report/artifact/log found. | **REPORTED BUT NOT VERIFIED for P0.5.5** (historical Playwright 5/5 evidence exists for P0.1.1; not linked to P0.5.5) |
| Real Upstash smoke: 20 команд | No Upstash smoke report/log/artifact found in `docs/`, `tests/`, `README*`, `CHANGELOG*`. `.tmp-st-smoke.mts` exists but is local memory-backend ad-hoc script (not Upstash, not 20-command smoke). | **REPORTED BUT NOT VERIFIED** |
| dynamic token reserve: PASS | Code confirms dynamic reserve (`estimateReservedTokens`, handler doubles for fallback). Unit test exists (`SEC-03: token estimate grows...`). No P0.5.5 execution artifact. | **REPORTED BUT NOT VERIFIED by execution artifact** (code/test presence supports) |
| concurrency: PASS | Code confirms concurrency lease/ZSET. Unit test exists. No real Upstash execution artifact. | **REPORTED BUT NOT VERIFIED by execution artifact** (code/test presence supports) |
| lease TTL: PASS | Code sets lease expiry (`AI_CONCURRENCY_LEASE_SECONDS`, PEXPIRE/ZADD score). No real Upstash execution artifact. | **REPORTED BUT NOT VERIFIED by execution artifact** (code presence supports) |
| release: PASS | Code releases on success/error/timeout/rate_limit; unit tests cover release. No real Upstash execution artifact. | **REPORTED BUT NOT VERIFIED by execution artifact** (code/test presence supports) |
| budget exhaustion: PASS | Unit test `enforces daily token budget (conservative reservation)` exists (see §5). No real Upstash execution artifact. | **REPORTED BUT NOT VERIFIED by execution artifact** (offline unit test exists) |

## 3) SEC-01 / SEC-03 status (code review)

### SEC-01 — Trusted Vercel IP headers / anti-spoofing
**Status: FIXED in code (operator/config caveats remain).**

Evidence:
- `getClientBudgetKey()` (`budget-guard.ts`) and `getClientRateLimitKey()` (`rate-limit.ts`) trust proxy headers only when `VERCEL === "1" || !!VERCEL_ENV` or `TRUST_PROXY_HEADERS === "true"`.
- In trusted-proxy mode they prefer `x-real-ip`, then first valid IP from `x-forwarded-for`.
- IP values are validated (`isValidIp`, IPv4/IPv6 basic format, max length 64); malformed values are ignored; fallback is `"unknown"` (hashed key).
- In non-trusted local/dev mode forwarded headers are ignored and key uses `"local"` shared bucket.
- Unit tests exist for SEC-01 local spoof, Vercel separation, malformed fallback.

Residual risks (not code regression):
- Outside Vercel + `TRUST_PROXY_HEADERS=true` requires trusted proxy that sanitizes forwarded headers; misconfig can re-open spoofing.
- Outside Vercel without `TRUST_PROXY_HEADERS=true`, spoofing blocked but clients share `"local"` bucket (availability/self-DoS risk).
- `.env.example` does not document `TRUST_PROXY_HEADERS` (B4, P2).

### SEC-03 — Dynamic token reservation / reserve matches max output tokens
**Status: FIXED in code (config discipline required).**

Evidence:
- `estimateReservedTokens()` computes dynamic estimate from transcript length (`chars/2` for Cyrillic/mixed, `chars/3` for mostly ASCII) + `AI_PROMPT_OVERHEAD_TOKENS` (default 1200) + `AI_RESERVED_OUTPUT_TOKENS` (default 4096) + floor (`AI_ESTIMATED_TOKENS_PER_REQUEST`, default 3000).
- `analyze-handler.ts` validates transcript first, reserves using estimate; when fallback provider is configured it doubles reserved estimate (`baseEstimatedTokens * 2`).
- Budget guard enforces daily token budget atomically with reservation in memory and Upstash Lua paths.
- Defaults align: `AI_RESERVED_OUTPUT_TOKENS=4096` matches `LLM_MAX_OUTPUT_TOKENS=4096`.
- `.env.example` warns reserve must be `>= LLM_MAX_OUTPUT_TOKENS`.

Residual risks:
- No runtime enforcement that `AI_RESERVED_OUTPUT_TOKENS >= LLM_MAX_OUTPUT_TOKENS` (B3, P2).
- Heuristic estimate is conservative but not token-exact.
- `AI_DAILY_TOKEN_BUDGET` code default is `0` (disabled) (B2, P1 for prod config).

## 4) Protection mechanisms (code review)

| Mechanism | Result | Evidence / note |
|---|---|---|
| Redis (Upstash REST) rate limits | PASS (code) | Per-IP minute/day, global day in Lua `reserveScript`; Upstash REST `EVAL`. |
| Global daily budget (requests) | PASS (code) | `mb:rl:gd` / `globalDay`. |
| Global daily token budget | PASS (code, conditional) | `mb:budget:day` when `AI_DAILY_TOKEN_BUDGET > 0`; code default `0` => prod must set non-zero. |
| Concurrency limit | PASS (code) | `mb:conc` ZSET with lease expiry; checked atomically before reserve. |
| Circuit breaker | PASS (code) | Failure window + threshold + open TTL; opens on error/timeout/rate_limit; success decays failures. |
| Kill switch | PASS (code) | `AI_REQUESTS_ENABLED=false` => `disabled`. |
| Fail-closed when Redis unavailable/misconfigured | PASS (code) | `FailClosedStore` in prod when no Upstash config; Upstash errors => `backend_unavailable`; catch path returns `backend_unavailable` for prod/upstash-configured modes. |
| No key/transcript leakage in logs | PASS (code review) | `logger.ts` logs only metadata; handler logs no body; safe error mapping. |
| Origin defense-in-depth | PASS (code) | POST requires same/allowed origin when Origin header present. |
| Request/body validation | PASS (code) | JSON content-type, UTF-8/body size limit, schema validation, transcript validation before LLM. |
| Budget reserve/release correctness | PASS (code + existing unit coverage) | Reserve before provider call; release on success/error/timeout/rate_limit; lease TTL protects stuck slots. |

## 5) Budget exhaustion test — token vs request count

**Question:** does the exhaustion test actually check tokens, not request count?

**Answer: yes, it checks token-budget exhaustion by reserved tokens.**

Evidence (`tests/unit/budget-guard.test.ts`, "enforces daily token budget (conservative reservation)"):
- Config sets `RATE_LIMIT_IP_PER_MINUTE=10`, `RATE_LIMIT_IP_PER_DAY=10`, `RATE_LIMIT_GLOBAL_PER_DAY=10`, `AI_MAX_CONCURRENT=10` (request/concurrency limits permissive).
- Sets `AI_DAILY_TOKEN_BUDGET=5000`, `AI_ESTIMATED_TOKENS_PER_REQUEST=3000`.
- First `checkAndReserve` (no explicit `estimatedTokens`) passes and reserves default 3000 tokens.
- Second `checkAndReserve` fails with `reason === "rate_limit_global_day"` because `3000 + 3000 > 5000`.

This can only be triggered by token budget, not request-count/day limits (those allow 10). Minor semantic note: memory/Upstash stores return reason `rate_limit_global_day` for token-budget exhaustion too (reason name is ambiguous), but the compared limit/remaining in code are token-budget values; the test asserts reason only. **Classification:** token-budget reservation test (offline/memory). Not real Upstash evidence.

## 6) Evaluation Runner smoke (A-006) — separate from security / Upstash / Playwright

**A-006 classification: QUALITY ISSUE (task extraction), NOT a security issue.**

Artifacts (`tests/evaluations/independent/reports/`):
- `smoke-live-2026-12-27T15-16-27-126Z` — FAIL 5/5 (request timeout). Runner live HTTP smoke.
- `smoke-live-2026-12-27T15-17-20-411Z` — PASS 5/5. Runner live HTTP smoke.
- `smoke-live-2026-12-27T15-18-38-663Z` — PASS 4 / FAIL 1 (`A-006`: expected `tasks.length=1`, got `0`). Runner live HTTP smoke.
- `smoke-live-2026-12-27T15-21-36-264Z` — PASS 4 / FAIL 1 (latest), same A-006 failure. Runner live HTTP smoke.

Run mode details (from artifact): `"live": true`, URL `http://localhost:3200/api/analyze`. Per runner README/report semantics, "live" means real HTTP request made by runner to running endpoint. **Backend LLM mode (real provider vs mock provider) is NOT recorded in these artifacts.** Therefore: **mock/real LLM = NOT VERIFIED by artifact** (local context suggests mock is possible; not proof).

Conclusion: A-006 does not indicate SEC-01/SEC-03/rate-limit/budget/circuit/fail-closed regression. It indicates unstable/failed task extraction quality in that scenario and blocks "stable 5/5 PASS" acceptance claim.

## 7) New security blockers after latest completed changes

No new P0/P1 code-level security regression found in reviewed files.

- **B1 (acceptance evidence, P1):** Real Upstash smoke has no artifact (**REPORTED BUT NOT VERIFIED**). Latest runner smoke is 4/5 FAIL (A-006 quality), so stable 5/5 not confirmed.
- **B2 (config, P1 before public prod):** `AI_DAILY_TOKEN_BUDGET` defaults to `0` (disabled) in code; must be non-zero in production env.
- **B3 (config/doc, P2):** No runtime guard ensuring `AI_RESERVED_OUTPUT_TOKENS >= LLM_MAX_OUTPUT_TOKENS`; relies on env discipline.
- **B4 (doc, P2):** `TRUST_PROXY_HEADERS` behavior not documented in `.env.example`.

## 8) Production env checklist (Vercel) — retained

### Mandatory before public production
- [ ] LLM provider creds set server-side (`SUPERTOKEN_API_KEY` / `DAHL_API_KEY` / `LLM_API_KEY` as applicable). No secrets in client vars.
- [ ] `AI_REQUESTS_ENABLED=true` (or intentionally `false` for emergency kill switch).
- [ ] `RATE_LIMIT_BACKEND=upstash` (or Upstash vars present) for distributed protection.
- [ ] `UPSTASH_REDIS_REST_URL` set to real Upstash REST URL.
- [ ] `UPSTASH_REDIS_REST_TOKEN` set to real Upstash REST token.
- [ ] **`AI_DAILY_TOKEN_BUDGET` set to a NON-ZERO value** (required; code default is `0`).
- [ ] `AI_RESERVED_OUTPUT_TOKENS >= LLM_MAX_OUTPUT_TOKENS` (plus margin if reasoning tokens possible).
- [ ] `AI_ESTIMATED_TOKENS_PER_REQUEST` conservative floor set (default 3000 acceptable as floor only).
- [ ] `RATE_LIMIT_IP_PER_MINUTE`, `RATE_LIMIT_IP_PER_DAY`, `RATE_LIMIT_GLOBAL_PER_DAY`, `AI_MAX_CONCURRENT` reviewed for expected traffic/cost.
- [ ] `AI_CIRCUIT_FAILURE_THRESHOLD/WINDOW/OPEN_SECONDS` reviewed.
- [ ] `MAX_TRANSCRIPT_LENGTH` / request size limits confirmed.
- [ ] `ALLOWED_ORIGINS` set if non-standard origins are needed.

### Vercel/deploy checks
- [ ] Deploy target is correct Vercel project/repo/production branch/domain.
- [ ] `VERCEL`/`VERCEL_ENV` present in production runtime (platform default) so IP trust mode is correct.
- [ ] No `TRUST_PROXY_HEADERS=true` unless behind a trusted proxy that sanitizes forwarded headers (not needed on Vercel).
- [ ] Secrets stored only in Vercel server env (never `NEXT_PUBLIC_*`).

## 9) Mandatory post-deploy checks — retained

- [ ] Confirm correct Vercel project/branch/domain.
- [ ] Confirm Upstash vars active and backend is not memory fallback.
- [ ] Confirm `AI_DAILY_TOKEN_BUDGET` is non-zero.
- [ ] Confirm kill switch works (`AI_REQUESTS_ENABLED=false` => safe 503 `PROVIDER_UNAVAILABLE`).
- [ ] Real Upstash smoke: rate limit gives 429 + `Retry-After`.
- [ ] Concurrency limit under parallel load => 429 `RATE_LIMITED`.
- [ ] Circuit breaker opens after induced provider failures and recovers after cooldown.
- [ ] Fail-closed: unavailable/invalid Redis backend => 503 `backend_unavailable`, no LLM call.
- [ ] Logs contain metadata only (no transcript, no keys).
- [ ] Playwright E2E happy path passes (5/5) with timestamp/commit/env evidence.
- [ ] Attach real Upstash smoke artifact (20-command or equivalent) showing dynamic reserve/concurrency/lease TTL/release/budget exhaustion on **real Upstash**.

## 10) Final verdict

**VERDICT: CONDITIONAL GO** (code-level security fixes present; P0.5.5 execution claims partially unverified).

- SEC-01/SEC-03: fixed in code.
- Protections: present in code.
- P0.5.5 claims (Playwright 5/5, real Upstash smoke 20 commands, dynamic reserve/concurrency/lease/release/budget exhaustion PASS): **REPORTED BUT NOT VERIFIED** by P0.5.5-specific artifacts (except historical P0.1.1 Playwright 5/5 evidence in TESTING.md, not tied to P0.5.5).
- A-006: quality extraction issue, not security; latest runner smoke 4/5 FAIL.

## 11) P0.4-H fallback note (updated)

P0.4-H independent fallback security review completed (code review + existing offline tests + targeted local run of 17 fallback tests). See `QA_REPORT_P0.4H_FALLBACK_SECURITY.md`.

**Verdict:** CONDITIONAL GO. Fallback containment is satisfied by code (one attempt, no cycles, 429/503 only, no fallback on 402/401/403/config/validation/Redis/kill switch/internal limits, doubled reservation, lease release, no key/transcript leakage found). Main gap is missing explicit regression test for 402 no-fallback; reliability nuances: total timeout equals primary timeout; circuit does not count primary failure when fallback succeeds.

*Independent reconciliation: mock/offline tests and runner HTTP smokes are not production/real-provider/real-Upstash proof.*
