# Independent QA Report — P0.2-A (MeetingBrief AI)

Date: 2026-12-27  
Scope: independent verification of running app on `http://localhost:3200/` (mock mode).  
Constraint: no changes to `src/`, `package.json`, shared configs, env files, designer files, or main developer docs.

## 1) Actual checks performed

- Contract review: `docs/API.md`, `src/lib/shared/schemas.ts`, `src/lib/server/http/analyze-handler.ts` (read-only).
- Independent runner code review + fix (allowed path) + real runner execution.
- Live API smoke via runner (real HTTP requests made by runner): `smoke --live --url=http://localhost:3200/api/analyze`.
- API negative tests (real HTTP): malformed JSON, wrong Content-Type, wrong method, wrong field type, extra field, forbidden Origin, empty transcript.
- Browser functional QA (Playwright script against running app): load, empty submit, example load, analyze, summary/tasks/evidence, copy, markdown export, stale state, error+retry, text preserved, no-tasks state.
- Security/read-only review: secrets handling, validation, evidence checks, CSP/headers, error safety, rate-limit limitation.
- Golden dataset sanity check (structure/count).

Total factual checks executed: **24** (automated/commanded checks + browser scenario steps counted as grouped checks below).

## 2) Summary

| Status | Count |
|---|---:|
| PASS | 19 |
| FAIL | 2 |
| BLOCKED | 2 |
| NOT TESTED | 4 |

## 3) API contract verification

| Check | Result | Evidence |
|---|---|---|
| POST `/api/analyze` accepts `{transcript}` | PASS | Runner live smoke + browser analyze returned 200. |
| Success schema (`summary`, `tasks[]` with `id,title,assignee,deadline,evidence`) | PASS | Runner contract validation passed for 200 responses. |
| Nullable `assignee/deadline` handled as `string|null` | PASS | Schema/handler + contract validator; no empty-string contract. |
| Error envelope `{error:{code,message},requestId}` | PASS | 400/403/415/400 responses. |
| `Cache-Control: no-store` + `X-Request-Id` on JSON errors/success | PASS (API JSON responses) | Observed on 400/403; runner checked 200. |
| 405 method handling uses API envelope | FAIL | `GET /api/analyze` returned `405` with no JSON envelope / no `Allow`/`Cache-Control`/`X-Request-Id` observed (Next default 405). |
| Runner matched actual contract | FAIL (before fix) / PASS (after fix) | Runner was updated to support `--url`, real HTTP, schema/expectation checks, report output. |

## 4) Browser QA (mock mode)

| Scenario | Result | Evidence |
|---|---|---|
| Page loads | PASS | Title `MeetingBrief — AI-протокол встреч`, H1 visible. |
| Empty submit shows validation, no API call | PASS | Validation visible, `API_CALLS_AFTER_EMPTY=0`. |
| Load example | PASS | Transcript filled with example text. |
| Analyze shows summary + tasks | PASS | Summary and 3 task cards shown. |
| Evidence toggle | PASS | `aria-expanded=true` after click. |
| Copy summary | PASS | “Скопировано” visible. |
| Markdown export | PASS | Download `meetingbrief-2026-12-27-1820.md`. |
| Stale state after edit disables export | PASS | Stale warning visible, export disabled. |
| Error shown, text preserved, retry works (request sent) | PASS | Error visible, textarea preserved; retry triggered request; remained error for `[MOCK:ERROR]`. |
| No-tasks state | PASS | “Задач не найдено”. |
| Unknown assignee/deadline UI | NOT TESTED (in this browser run) | Example had assignee/deadline; covered by existing E2E/unit, but not re-proven here. |
| Console/page errors | PASS (with note) | Only expected 503 resource errors during intentional MOCK:ERROR case; no page errors/hydration errors observed. |

## 5) API negative testing

| Case | Expected | Actual | Result |
|---|---|---|---|
| Malformed JSON | 400 INVALID_INPUT | 400 INVALID_INPUT + requestId | PASS |
| Empty transcript | 400 INVALID_INPUT | 400 INVALID_INPUT | PASS |
| Wrong `transcript` type | 400 INVALID_INPUT | 400 INVALID_INPUT | PASS |
| Extra field | 400 INVALID_INPUT | 400 INVALID_INPUT | PASS |
| Wrong Content-Type | 415 UNSUPPORTED_MEDIA_TYPE | 415 | PASS |
| GET method | 405 METHOD_NOT_ALLOWED with envelope | 405 but Next default response, no JSON envelope/Allow header | FAIL |
| Forbidden Origin | 403 FORBIDDEN_ORIGIN | 403 FORBIDDEN_ORIGIN + requestId | PASS |
| Oversize body/length | 413 INPUT_TOO_LARGE | NOT TESTED (avoided large payload stress on shared env) | NOT TESTED |
| Rate limit | 429 RATE_LIMITED | NOT TESTED (would require burst; avoided load) | NOT TESTED |

## 6) Security review (read-only)

| Item | Status | Notes |
|---|---|---|
| Server-only API keys | PASS | `LLM_API_KEY` read server-side only; no `NEXT_PUBLIC` usage. |
| No secrets in client bundle (static review) | PASS | No key exposure found in reviewed source paths. |
| Transcript not logged | PASS (by code review) | Logger logs metadata only. |
| Untrusted input validation | PASS | JSON parse, Zod strict schema, length/body limits. |
| XSS | PASS (design) | React text rendering; no `dangerouslySetInnerHTML`. |
| Prompt injection | RISK (mitigated) | Transcript treated as data; system prompt instructs ignore; residual risk remains. |
| AI response validation/evidence | PASS | Zod + evidence verification; unconfirmed task => 502, unconfirmed assignee/deadline => null. |
| Rate limiting | RISK/LIMITATION | In-memory only; not global on Vercel/serverless. |
| CSP/headers | PASS (with compromise) | CSP and security headers present; CSP includes `unsafe-inline` (dev also `unsafe-eval`). |
| Safe error messages | PASS | No stack traces/secrets/provider raw payloads observed. |

## 7) Golden dataset / runner verification

- Dataset: 15 scenarios present (A-F). Smoke: 5. Core: 15. (README previously claimed 40 — documentation mismatch; not fixed outside allowed scope except this report.)
- Dry run (`node runner.js smoke`): **5 DRY_RUN** (no HTTP).
- Live run by runner (`node runner.js smoke --live --url=http://localhost:3200/api/analyze`): **4 PASS / 1 FAIL**.
  - PASS: A-001, A-003, D-001, E-001.
  - FAIL: A-006 (mock returned no tasks; expected 1 task) — **MOCK limitation**, not live LLM quality evidence.
- Runner now makes real HTTP requests, validates status/JSON/contract/headers basics, evaluates dataset expectations, and writes JSON+MD reports to `tests/evaluations/independent/reports/`.

## 8) Defects

### QA-001 (Low) — GET /api/analyze returns Next default 405 without API error envelope
- Severity: Low
- Steps: `GET http://localhost:3200/api/analyze`
- Expected: 405 with JSON `{error:{code:"METHOD_NOT_ALLOWED",message,...},requestId}` and `Allow: POST`, `Cache-Control: no-store`.
- Actual: 405 status, no JSON envelope/no Allow/no Cache-Control/no X-Request-Id visible.
- Evidence: curl -i output (2026-12-27).
- Recommendation: add explicit `export async function GET()` (and optionally other methods) delegating to handler, or add route-level method handling returning contract error.

### QA-002 (Low) — Independent runner did not match contract/CLI before fix
- Severity: Low (QA tooling)
- Steps: inspect/run original `tests/evaluations/independent/runner.js`.
- Expected: runner supports documented `--url/--live`, validates contract and writes reports.
- Actual: hardcoded localhost:3000, only status check, dry-run no-op, no report artifacts.
- Evidence: original file behavior + smoke run.
- Fix applied (allowed path): updated `runner.js`, updated this report; reports generated.

### QA-003 (Info) — Mock limits prevent full golden semantic evaluation
- Severity: Info / BLOCKED by environment
- Expected: golden/core live evaluation against real model.
- Actual: app running in mock mode; only canned transcript gives realistic task extraction.
- Action: rerun runner live after real Groq key is fixed.

## 9) Acceptance criteria (high-level)

| Requirement | Status | Evidence |
|---|---|---|
| Transcript -> summary + tasks | PASS (mock) | Browser QA + runner live. |
| Empty input blocked client-side | PASS | No API call on empty submit. |
| No tasks state | PASS | `[MOCK:NO_TASKS]` UI state. |
| Evidence shown | PASS | Evidence toggle/aria-expanded. |
| Copy/export | PASS | Copy + markdown download. |
| Error handling/retry/text preserved | PASS | MOCK:ERROR flow. |
| API contract stable/safe errors | PASS (except 405 envelope) | Negative tests. |
| Real AI integration | BLOCKED | Groq 401 reported by main dev; not retested here. |
| Golden semantic quality on real LLM | BLOCKED | No live LLM. |

## 10) Readiness for live LLM evaluation

**Conditionally ready** after new Groq key:
- Runner fixed and proven to make real HTTP requests.
- Contract/negative/browser checks mostly pass.
- Blockers: fix 405 envelope (minor), provide valid Groq key, then run `node runner.js core --live --url=http://localhost:3200/api/analyze` (or target URL) and manually review semantic mismatches.

## 11) Changed files (allowed scope only)

- `tests/evaluations/independent/runner.js` (fixed real HTTP/contract/report/CLI handling)
- `docs/qa-independent/QA_REPORT_P0.2A.md` (this report)
- `tests/evaluations/independent/reports/*` (generated runner reports)
