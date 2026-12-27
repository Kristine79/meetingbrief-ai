# Implementation Plan (P0.1)

## Статус

P0.1 реализован в этой сборке.

## Этапы

1. **Каркас проекта** — Next.js TS strict, Tailwind, ESLint/Prettier, Vitest, Playwright, структура папок, env.
2. **Контракты и схемы** — shared types, Zod request/response/raw LLM schema, константы, ошибки.
3. **LLM слой** — config allowlist, provider interface, Groq OpenAI-compatible adapter, mock provider.
4. **Analysis service** — prompt v1 + JSON schema, parse, evidence validation, normalization, server IDs.
5. **API route** — method/content-type/origin/rate limit/body limit/validation/error mapping/logging.
6. **UI** — workspace state hook, form/result components, states, copy/export, responsive layout.
7. **Тесты** — unit, integration, E2E mock, evaluation fixtures.
8. **Документация** — README, docs, ADR, security/privacy/threat model, learning journal.
9. **Проверки** — lint/typecheck/tests/build/E2E, one live Groq smoke.

## Риски

- Галлюцинации LLM → strict schema + evidence validation.
- Prompt injection → transcript как данные, явные правила в system prompt.
- Утечка секретов → server-only env, gitignore, no logs.
- Serverless rate limit → in-memory MVP + документация.
- Дрейф контракта → Zod как source of truth.

## Definition of Done (P0.1)

- Контрольный пример проходит.
- API возвращает корректный DTO/ошибки.
- Тесты и build проходят.
- Документация и ADR созданы.
- Секреты не утекли.
- Live smoke выполнен не более 1 раза (или честно зафиксирован результат).
