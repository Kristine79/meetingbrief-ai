# Changelog

## Unreleased

### Added

- Restored the visible brand header and demo-state toolbar.
- Added demo-only UI states: Empty, Draft, Loading, Ready, No tasks, Error, Stale.
- Minimal extraction-prompt improvements for direct assignments, explicit assignees/deadlines, cancellation, and concrete summaries.
- Documentation and evidence for Dahl/DeepSeek live smoke checks.
- P0.8: demo result includes Elena's layout task grounded in the example transcript; privacy docs and UI copy clarify MeetingBrief storage vs. external AI provider processing.

### Provider support

- Dahl DeepSeek V4 Flash: live A-001/A-006 smoke confirmed in `docs/evidence/p0.7-deepseek-live-acceptance.md`.
- SuperToken and Gemini adapters remain supported, but the P0.7 SuperToken probe returned provider unavailable and no fallback was enabled.
- Existing fallback mechanism remains for temporary provider 429/503 errors.

## 0.1.0 - 2026-05-07 (P0.1 MVP)

### Added

- Next.js App Router implementation for the Russian MeetingBrief UI.
- `POST /api/analyze` with structured responses and safe error envelopes.
- Server-only LLM adapter/configuration with strict structured output.
- Evidence validation against the source transcript.
- UI states: idle, validation error, loading, success, empty tasks, error/retry.
- Copy actions and local Markdown export.
- Unit, integration, and mock E2E coverage; evaluation fixtures and runner.
- Technical documentation, ADRs, threat model, privacy document, and CI workflow.
