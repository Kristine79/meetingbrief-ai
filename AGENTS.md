<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Project rules (MeetingBrief)

- Учебный MVP P0.1. Не начинать P0.2 без запроса.
- Секреты только в server env (.env.local), не в NEXT_PUBLIC_*, не в коде/логах.
- Перед изменениями проверять git status; не делать commit/push/deploy без явного запроса.
- Не использовать платные API без подтверждения; реальные LLM-запросы только осознанно (smoke/eval по правилам README/TESTING).
- Источник истины контрактов — Zod-схемы в src/lib/shared/schemas.ts.
- Любой ответ LLM считать недоверенным: parse + schema + evidence validation.
- Текст встречи не логировать и не сохранять.
- Проверки перед сдачей: lint, typecheck, unit, integration, build, e2e (mock).
