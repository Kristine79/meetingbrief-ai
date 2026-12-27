# MeetingBrief — AI Meeting Brief

MeetingBrief is an educational fullstack MVP for a portfolio: paste a meeting transcript and receive a short summary and a list of tasks extracted only from the text. Each task includes an evidence quote for manual verification.

> AI can be wrong. Always verify the result against evidence quotes.

## Features

- Analyze a meeting transcript (Russian/mixed text).
- Short summary (1–2 sentences) grounded in the transcript.
- Tasks with title, assignee, deadline, and evidence quote.
- Empty task list is valid (`tasks: []`).
- UI states: empty, loading, success, error, validation, no tasks, stale result.
- Copy summary/tasks/full result and export Markdown locally in the browser.
- Demo mode for UI-state preview without real AI requests, plus the normal working mode.

## Limitations

- No database, accounts, history, analytics, or background jobs.
- The transcript is sent to an external LLM provider only when the user explicitly starts analysis (server-side).
- Do not paste confidential data without permission.
- Relative deadlines are preserved as stated; no calendar date is invented.
- Rate limiting and budget guards are MVP protection, not a guarantee of global serverless limits.
- No production deployment is claimed or performed.

## Stack and architecture

- **Frontend:** Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4, Lucide React.
- **Validation:** Zod 4 for request/input/output and provider structured responses.
- **Server:** Next.js Route Handler `POST /api/analyze`, server-only configuration/secrets, rate limit, budget guard, safe errors.
- **LLM:** server-only adapters (OpenAI-compatible and Gemini native). Provider output is treated as untrusted: JSON parse → Zod → evidence validation against transcript.
- **Testing:** Vitest, Playwright/Chromium mock E2E, ESLint, Prettier.

```mermaid
flowchart LR
  U[User] --> UI[Next.js UI]
  UI -->|POST /api/analyze| API[Route Handler]
  API --> V[Validation + limits + budget guard]
  V --> S[analyzeMeeting]
  S --> P[Server-only LLM adapter]
  P --> LLM[External LLM API]
  LLM --> P --> S
  S --> EV[Zod + evidence validation]
  EV --> UI
```

## Modes

- **Working mode:** enter a transcript and run analysis through `/api/analyze` with a configured provider/key.
- **Demo mode:** UI-state toolbar for empty/draft/loading/success/no tasks/error/stale preview. It uses local mock data and never performs real AI requests. Editing or clearing form data returns the workspace to normal mode.

## LLM provider: DeepSeek V4 Flash through Dahl

A confirmed local live smoke check (A-001/A-006 with the updated extraction prompt) showed that **Dahl** (`deepseek-ai/DeepSeek-V4-Flash-0731`) returned successful structured responses with the expected tasks, assignees, deadlines, and evidence-grounded output. Evidence is documented in `docs/evidence/p0.7-deepseek-live-acceptance.md`.

SuperToken and Gemini adapters remain supported in configuration for existing development/evaluation flows. SuperToken was unavailable in the P0.7 probe. No provider result is guaranteed by design; always use the configured key and verify provider availability.

## Quick start

```bash
npm install
cp .env.example .env.local
# Set DAHL_API_KEY in .env.local (never commit it)
npm run dev
```

Open http://localhost:3000.

## Environment variables

See `.env.example`. All LLM keys and provider settings are server-only; never use `NEXT_PUBLIC_*` for secrets.

| Variable | Purpose |
|---|---|
| `LLM_PROVIDER` / `LLM_MODEL` / `LLM_BASE_URL` | Provider/model allowlist configuration |
| `DAHL_API_KEY` / `SUPERTOKEN_API_KEY` / `LLM_API_KEY` | Server-only API keys |
| `LLM_FALLBACK_PROVIDER` | Optional fallback (temporary 429/503 only, one attempt) |
| `LLM_TIMEOUT_MS` / `LLM_MAX_OUTPUT_TOKENS` | Timeout and output token limit |
| `MAX_TRANSCRIPT_LENGTH` | Maximum transcript length |
| `RATE_LIMIT_*` / `AI_*` / `UPSTASH_*` | Rate/budget/circuit protection |

## Commands

```bash
npm run dev
npm run build
npm run start
npm run lint
npm run typecheck
npm run format:check
npm run test
npm run test:unit
npm run test:integration
npm run test:e2e
npm run check
```

## Testing

- **Unit/integration (Vitest):** validation, parsing/evidence checks, schemas, errors, provider adapters, rate limits and budget guard.
- **E2E (Playwright, Chromium, mock mode):** working UI scenarios, validation/retry, evidence, copy/download, mobile overflow.
- **Evidence:** actual mock/live smoke artifacts are stored under `docs/evidence/`.

## Security and privacy

- LLM keys are server-only.
- Transcript text is not logged; logs contain request metadata only.
- API responses use `Cache-Control: no-store`.
- See [SECURITY.md](SECURITY.md) and the documents in `/docs`.

## Documentation

- [README.md](README.md)
- [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/API.md](docs/API.md)
- [docs/TESTING.md](docs/TESTING.md)
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)
- [docs/ROADMAP.md](docs/ROADMAP.md)
- [CHANGELOG.md](CHANGELOG.md)
