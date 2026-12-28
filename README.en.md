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
- Compact three-step onboarding for new users.
- Evidence source check: "Показать источник" searches the current transcript, highlights the context, and selects the fragment; multiple matches are never resolved arbitrarily.
- Inline manual correction of the assignee and deadline: the original AI output is kept intact, the field is marked "Уточнено вручную", and the original value can be restored; overrides live only in page memory and reset on a new analysis.
- Copy the summary, tasks, or full result and export Word (.docx), PDF, Excel (.xlsx), and Markdown (.md) from one menu — every format is built in the browser from "AI result + manual overrides".
- Provide an interactive demo mode without real AI requests, while preserving the normal working mode.
- Adaptive interface for desktop (1440px) and mobile (390px) devices.
- Protect stale results after transcript edits or clearing with undo option.
- User FAQ with 8 common questions in accordion interface.
- Comprehensive documentation in Russian and English.

## Beyond the Requirements

### A. PRODUCT IMPROVEMENTS

- **Structured meeting protocol:** comprehensive summary + task list with verified citations from source transcript.
- **Decision extraction:** summary contains only key agreements without fabrication.
- **Assignee and deadline identification:** automatic extraction of responsible parties and deadlines from text with manual override marking.
- **Source transcript citations:** each task includes evidence citation for verification against original text.
- **Interactive source navigation:** "Show source" finds and highlights the citation in the transcript.
- **Manual assignee/deadline editing:** inline editing with preservation of original AI values and "Manually updated" marker.
- **Human-in-the-loop:** user maintains control over final protocol through manual overrides.
- **Export to Word, PDF, Excel, and Markdown:** all formats built from "AI result + manual overrides" in browser.
- **Result copying:** copy summary, tasks, or full result to clipboard.
- **Compact onboarding:** three-step introduction process without AI requests.
- **User FAQ:** 8 common questions in accordion interface.

### B. USER EXPERIENCE

- **Adaptive interface:** custom components and responsive layout for desktop (1440px) and mobile (390px).
- **Mobile compatibility:** proper functionality on viewports 320–1920px with touch interface.
- **Interactive demo mode:** `/demo` with seven UI states without real AI requests.
- **Clear error messages:** detailed validation, network, and AI response errors.
- **Missing data handling:** correct empty state (`tasks: []`) and protection against invalid input.
- **Text preservation on AI failures:** text saved during errors with retry option.
- **Accessibility support:** ARIA attributes, keyboard navigation, screen reader compatibility.

### C. AI ENGINEERING

- **Structured LLM responses:** strict JSON schemas for predictable model output.
- **Output validation:** Zod validation with rejection of invalid formats.
- **Grounding on source transcript:** evidence validation links results to original text.
- **Evidence-based extraction:** each task contains source text citation for verification.
- **Invalid response handling:** automatic rejection of responses without verified evidence.
- **Evaluation Runner:** system for AI response quality assessment with golden dataset.
- **AI quality control:** smoke tests with real LLM requests for quality verification.
- **External provider error handling:** graceful handling of 429/503 with optional fallback.

### D. SECURITY & COST CONTROL

- **Rate Limiting:** request frequency limiting (memory backend for local, Upstash for production).
- **Token Budget Management:** daily token budget control with fail-closed on exceeded limits.
- **Parallel Request Limitation:** lease mechanism for limiting concurrent AI requests.
- **Budget Guard:** token reservation before request and output limit validation.
- **Circuit Breaker:** automatic provider disable on error series with auto-recovery.
- **Kill Switch:** emergency AI request disable via `AI_REQUESTS_ENABLED=false`.
- **API Key Protection:** server-only configuration without client exposure.
- **Server-side provider configuration:** all provider settings on server only.
- **Fail-closed protection:** safe rejection on configuration or limit errors.
- **Secure error handling:** normalized responses without stack traces or secrets.
- **Spreadsheet formula injection protection:** validation and escaping in Excel export.
- **Upstash Redis for security mechanisms:** distributed rate limiting and token budget in production.

### E. QUALITY ENGINEERING

- **Unit Testing:** 295 tests (21 files) - schemas, parser, evidence, HTTP errors, providers, limits.
- **Integration Testing:** 33 tests (2 files) - complete `/api/analyze` handler with mock provider.
- **Playwright E2E Testing:** 11 tests - UI scenarios in Chromium with mock provider.
- **Independent review:** manual testing and code review before release.
- **TypeScript Typecheck:** strict typing without errors.
- **ESLint:** code checking without warnings.
- **Production Build:** optimized build for production.
- **Responsive testing:** validation on desktop (1440px) and mobile (390px) viewports.
- **Failure scenario testing:** verification of AI, network, and validation error handling.
- **Export file validation:** structure and content verification for Word/PDF/Excel/Markdown.
- **Limitations documentation:** clear description of known limitations and assumptions.

### F. DEPLOYMENT & DOCUMENTATION

- **Public GitHub repository:** open source code with comprehensive documentation.
- **Production deployment on Vercel:** automated deployment from GitHub.
- **Interactive demo version:** `/demo` for UI exploration without AI quota consumption.
- **Bilingual README:** complete documentation in Russian and English.
- **Testing documentation:** detailed description of testing strategy and coverage.
- **Roadmap and known limitations:** clear planning and limitations declaration.

## Limitations

- No database, accounts, history, analytics, or background jobs.
- Manual assignee/deadline overrides are not stored on the server and do not survive a page reload; the evidence quote is never changed by a manual edit.
- The current analysis schema extracts only a summary and tasks: there is no separate decisions list, and Word/PDF/Excel state this explicitly.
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

- **Unit/integration (Vitest):** 295 tests (21 files) - schemas, parser, evidence (including source search), HTTP errors, provider/fallback, rate limits, budget/concurrency/circuit, mock provider behavior, the shared protocol, and DOCX/PDF/XLSX/Markdown generators (file structure, Cyrillic, formula injection).
- **E2E (Playwright/Chromium):** 33 tests (2 files) - mock UI scenarios, retry, assignee/deadline editing, source check, FAQ/onboarding, demo, stale state, mobile, viewports 320–1920, and downloads of all 4 formats with real file validation.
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

## My Development Approach

I applied AI-assisted development with full human control at each stage:

1. **Business problem analysis:** in-depth study of user needs for meeting automation.
2. **Product requirements definition:** MVP decomposition into minimum viable feature set with clear acceptance criteria.
3. **Solution design with AI tools:** using LLMs for code generation and idea generation while maintaining architectural control.
4. **Technology stack selection:** Next.js 16, React 19, TypeScript, Tailwind CSS with focus on performance and security.
5. **Development decomposition:** step-by-step implementation from basic functionality to advanced features.
6. **AI coder coordination:** integration of generated code with manual refinement and optimization.
7. **Manual interface testing:** hands-on UX/UI testing across different devices and viewports.
8. **Automated testing organization:** comprehensive test coverage with unit, integration, and E2E tests.
9. **Independent review:** code review focusing on security, performance, and best practices compliance.
10. **Security control:** implementing multi-layer protection including rate limiting, budget control, and prompt injection protection.
11. **AI cost management:** token optimization and protective mechanisms for cost control.
12. **Documentation and release preparation:** creating comprehensive documentation for users and technical specialists.

This approach allowed me to create a quality product with minimal risks and maximum transparency for the employer.

## Documentation

- [README.md](README.md)
- [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/API.md](docs/API.md)
- [docs/TESTING.md](docs/TESTING.md)
- [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md)
- [docs/ROADMAP.md](docs/ROADMAP.md)
- [CHANGELOG.md](CHANGELOG.md)
