# MeetingBrief — AI Meeting Brief

MeetingBrief is an educational fullstack portfolio MVP. Paste a meeting transcript and receive a short summary and a verifiable task list extracted only from the source text. Each task includes an evidence quote for manual review.

- **Production:** https://meetingbrief-ai-eight.vercel.app/
- **Interactive demo:** https://meetingbrief-ai-eight.vercel.app/demo

![MeetingBrief working interface](docs/screenshots/demo-success-desktop.png)

> AI can make mistakes. Verify every result against the transcript.

## Features

- Analyze Russian and mixed-language meeting transcripts.
- Generate a short 1–2 sentence summary grounded in the transcript.
- Extract tasks with title, assignee, deadline, and evidence quote.
- Return a valid empty task list (`tasks: []`).
- Cover empty, loading, success, error, validation, no-task, and stale-result UI states.
- Copy the summary, tasks, or full result and export Markdown locally.
- Provide an interactive demo mode without real AI requests, while preserving the normal working mode.
- Adapt the interface for desktop/mobile and protect stale results after transcript edits or clearing.

## Beyond the Requirements

The project includes these additional, implemented engineering capabilities:

- **Structured Output and Zod validation:** strict schemas for input, model response, and public API output.
- **Evidence-based extraction:** results are linked to quotations from the source transcript.
- **Prompt-injection protection:** user transcript content is separated from system instructions and never treated as instructions.
- **Server-only API keys:** provider keys are read only by server code; no secret is exposed in client variables.
- **Upstash distributed rate limiting:** optional distributed Redis backend for production, with memory backend for local development.
- **Token Budget Guard:** daily reserved token budget and output-limit checks before analysis.
- **Concurrency Control:** limit simultaneous AI requests with a lease mechanism.
- **Circuit Breaker and Kill Switch:** provider circuit opening after repeated failures and an emergency request kill switch.
- **Swappable LLM providers:** Groq, Gemini, Dahl, and SuperToken adapters behind a server-only allowlist.
- **Optional fallback:** a one-attempt fallback mechanism for temporary 429/503 responses is implemented and tested, but is not activated unless `LLM_FALLBACK_PROVIDER` is explicitly configured.
- **Markdown export and clipboard:** browser-local Markdown download and clipboard copy.
- **Stale-result protection and undo-clear:** editing or clearing the transcript marks an old result stale and offers undo for clear operations.
- **Interactive demo mode:** inspect local UI states without sending transcript data to a provider.
- **Adaptive original design:** custom UI components and responsive layouts for desktop and mobile.
- **Automated tests:** unit, integration, Playwright/mock E2E, and evaluation fixtures with an explicitly live smoke mode.

## Limitations

- No database, accounts, history, analytics, or background jobs.
- Transcript text is sent to an external LLM provider only when the user explicitly starts analysis.
- Do not paste confidential data without permission.
- Relative deadlines remain textual; no calendar date is invented.
- Cost/rate protection depends on environment configuration and is not a global serverless guarantee without Upstash.
- Strict schemas and evidence validation reduce hallucination risk, but do not provide a 100% guarantee against incorrect model output.
- The current primary provider is Dahl with `deepseek-ai/DeepSeek-V4-Flash-0731`; the actual Vercel production configuration can only be confirmed from that environment, and credentials are never published here.

## Stack and Architecture

- **Frontend:** Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4, Lucide React.
- **Validation:** Zod 4 for input, public output, and provider structured responses.
- **Server:** Next.js Route Handler `POST /api/analyze`, server-only environment, limits, budget guard, and safe errors.
- **LLM:** OpenAI-compatible and Gemini-native adapters. Provider output is untrusted: JSON parse → Zod validation → evidence validation.

```mermaid
flowchart LR
  U[User] --> UI[Next.js UI]
  UI -->|POST /api/analyze| API[Route Handler]
  API --> V[Validation + limits + guards]
  V --> S[analyzeMeeting]
  S --> P[Server-only LLM adapter]
  P --> LLM[External LLM API]
  LLM --> P --> S
  S --> EV[Zod + evidence validation]
  EV --> UI
```

## Architecture Decisions and Trade-offs

- **A contract instead of free-form output:** Zod and evidence validation provide a predictable API, but may reject a model response that cannot substantiate a quotation.
- **Server-side protection:** API keys and limits stay outside the browser. This requires careful production secret and fail-closed configuration.
- **Provider abstraction:** provider switching is isolated behind adapters, but extraction quality still depends on model behavior and prompts.
- **Memory versus Upstash:** memory limits are simple for local/dev use; Upstash is required for shared serverless state. It must be configured and smoke-tested in production separately.
- **Mock/demo for UI:** mock tests keep UI coverage deterministic and avoid network costs, but they are not real LLM quality tests.

## Modes

- **Working mode:** enter a transcript and run `POST /api/analyze` with a configured provider and key.
- **Demo mode:** `/demo` and a state toolbar for Empty/Draft/Loading/Success/No Tasks/Error/Stale. Demo data is local and no real AI request is made.

## LLM Providers and Dahl

The current primary provider is Dahl with model `deepseek-ai/DeepSeek-V4-Flash-0731`. Adapters also support Groq, Gemini, and SuperToken; provider and model selection is server-only environment configuration.

A confirmed local Dahl live smoke with the updated prompt returned HTTP 200 for A-001/A-006. The actual A-006 golden-dataset fixture requires the task “нарисовать баннер”, assignee “Сергей”, deadline “среда”, and evidence “Сергей, нарисуй баннер к среде”. Evidence: `docs/evidence/p0.7-deepseek-live-acceptance.md`. This does not guarantee stable provider quality across every scenario.

## Requirements

- Node.js `>=22.12.0`, as specified in `package.json`.
- npm.
- No real LLM key is needed for local mock/demo use.
- Real analysis requires a provider key in server-only environment variables.

## Local/Production Run

### Local

```bash
npm install
cp .env.example .env.local
# Configure one server-only provider key and the protection settings.
npm run dev
```

Open http://localhost:3000. Interactive demo: http://localhost:3000/demo.

For a local mock UI run, set `ENABLE_MOCK_LLM=true`. Mock mode is disabled in production.

### Production

Configure server/Vercel variables: provider and key, `AI_REQUESTS_ENABLED=true`, a positive `AI_DAILY_TOKEN_BUDGET`, aligned token limits, and Upstash for distributed mode.

Build and run the production bundle locally:

```bash
npm run build
npm run start
```

Production deployment requires separate verification of the project ID/name, production domain, and GitHub production branch.

## Environment Variables

See `.env.example` for the complete template. Provider configuration and secrets must be server-only; never use `NEXT_PUBLIC_*` for secrets.

| Variable                                              | Purpose                                                 |
| ----------------------------------------------------- | ------------------------------------------------------- |
| `LLM_PROVIDER` / `LLM_MODEL` / `LLM_BASE_URL`         | Provider/model allowlist configuration                  |
| `DAHL_API_KEY` / `SUPERTOKEN_API_KEY` / `LLM_API_KEY` | Server-only provider keys                               |
| `LLM_FALLBACK_PROVIDER`                               | Optional fallback for 429/503; not activated by default |
| `LLM_TIMEOUT_MS` / `LLM_MAX_OUTPUT_TOKENS`            | Timeout and output token limit                          |
| `MAX_TRANSCRIPT_LENGTH`                               | Maximum transcript length                               |
| `RATE_LIMIT_*` / `AI_*`                               | Rate, concurrency, token budget, and circuit settings   |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Distributed production rate/budget storage              |
| `ALLOWED_ORIGINS` / `TRUST_PROXY_HEADERS`             | Origin restrictions and trusted proxy settings          |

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
npm run test:e2e       # Playwright mock mode
npm run evaluate        # dry-run fixtures; live mode is explicit-only
npm run check
```

## Testing Status

- **Unit/integration (Vitest):** schemas, parser, evidence, HTTP errors, provider/fallback, rate limits, budget/concurrency/circuit, and mock provider behavior.
- **E2E (Playwright/Chromium):** mock UI scenarios, retry, export/clipboard, stale state, and mobile layout.
- **Mock/E2E tests are not real LLM tests.** They validate application behavior with deterministic providers.
- **Evaluation fixtures:** semi-automated quality loop; live runs are explicit and do not belong in the normal CI suite.
- **Dahl limitation:** live smokes confirm only the specific cases and prompt conditions tested; stable 100% extraction quality is not claimed.

See [docs/TESTING.md](docs/TESTING.md) and [docs/evidence](docs/evidence/).

## Security and Privacy

- LLM keys exist only on the server.
- MeetingBrief does not store transcripts: there is no database, history, or accounts; transcript text is not written to application logs or browser storage.
- When analysis is explicitly started, the transcript is sent to an external AI provider (currently Dahl) for processing. MeetingBrief does not control or guarantee the provider's data retention; do not paste confidential data without permission.
- API responses use `Cache-Control: no-store`.
- See [docs/PRIVACY.md](docs/PRIVACY.md), [SECURITY.md](SECURITY.md), and [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

## Future Plans

P0.2 is not started automatically. Possible next steps:

- Analysis history with explicit user-controlled storage.
- Authentication and team access.
- Additional export integrations.
- Larger golden datasets and regression evaluations.
- Stricter security headers and observability.
- File input and improved attribution.

Current focus and status: [docs/ROADMAP.md](docs/ROADMAP.md).

## Documentation

- [README.md](README.md)
- [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/API.md](docs/API.md)
- [docs/TESTING.md](docs/TESTING.md)
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)
- [docs/ROADMAP.md](docs/ROADMAP.md)
- [CHANGELOG.md](CHANGELOG.md)
