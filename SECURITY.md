# Security

## Секреты

- `LLM_API_KEY` хранится только в серверных переменных окружения (`.env.local`, секреты CI/хостинга).
- Запрещено использовать `NEXT_PUBLIC_` для ключей и любых секретов.
- `.env.local` и `.env.*` игнорируются git (кроме `.env.example`).
- В коде, тестах, логах и документации не публикуются реальные ключи.

## Обработка данных

- Расшифровка отправляется на сервер приложения и затем во внешний LLM-провайдер (основной текущий — Dahl, модель `deepseek-ai/DeepSeek-V4-Flash-0731`) только при явном запуске анализа.
- MeetingBrief не сохраняет расшифровки и результаты: нет БД, истории встреч и файлового хранилища.
- Текст расшифровки и сырой ответ модели не пишутся в логи.
- Логи содержат только безопасные метаданные: `requestId`, статус, длительность, код ошибки, provider, model.
- MeetingBrief не контролирует и не гарантирует условия и сроки хранения данных на стороне внешнего AI-провайдера; см. `docs/PRIVACY.md`.

## Защитные меры в приложении

- Серверная валидация JSON и схемы запроса (Zod, strict object).
- Ограничение размера тела запроса и длины расшифровки.
- Проверка `Content-Type` и базовая Origin-проверка для браузерных POST.
- In-memory rate limit (MVP).
- Allowlist провайдера/модели/base URL.
- Таймаут запроса к LLM, ограничение размера ответа, `redirect: "error"`.
- Структурированный вывод LLM + Zod + проверка evidence по исходному тексту.
- Безопасные ответы об ошибках без stack trace/секретов.
- `Cache-Control: no-store` для API.
- Security headers и CSP в `next.config.ts`.

## Известные ограничения MVP

- In-memory rate limit не глобален в serverless-среде.
- CSP использует безопасный компромисс без nonce (`'unsafe-inline'` в script/style policy) ради простоты App Router; план ужесточения — в `docs/THREAT_MODEL.md`.
- Локальная проверка утечек секретов основана на дисциплине и gitignore; автоматический secret-scan в CI можно добавить позже.

## Сообщить о проблеме

Для учебного репозитория: не публикуйте реальный ключ/персональные данные в issue. Опишите шаги воспроизведения на синтетическом примере.

## Budget protection (P0.5)

- Kill switch: `AI_REQUESTS_ENABLED=false` disables external AI calls (UI remains available).
- Distributed limits (Upstash Redis REST): per-IP minute/day, global day, global concurrent AI calls.
- Production: if Redis backend is unavailable/misconfigured, API fails closed (no external LLM call).
- Circuit breaker opens after repeated provider failures/timeouts/rate limits and auto-recovers after cooldown.
- Concurrency slot is reserved before LLM call and released on success/error/timeout (TTL lease protects from stuck slots).
- Logs remain metadata-only (no transcript, no keys).

## P0.5.7 security closure (config hardening)

- **B2 (daily token budget, public production):** when AI is enabled in public/production mode (`NODE_ENV=production` or Vercel), `AI_DAILY_TOKEN_BUDGET` must be a positive integer. Missing/0/negative/invalid value => fail-closed (no external LLM call). Kill switch (`AI_REQUESTS_ENABLED=false`) remains a safe disable.
- **B3 (output reservation):** `AI_RESERVED_OUTPUT_TOKENS` must be >= `LLM_MAX_OUTPUT_TOKENS`. If a reasoning-capable provider is configured (primary or fallback, e.g. Groq with `reasoningEffort`), runtime validation requires an extra safety margin (256 tokens) to reduce under-reservation risk. Invalid/missing/insufficient value => fail-closed before external LLM call.
- **B4 (trusted proxy headers):** `TRUST_PROXY_HEADERS` default is unset/false. On Vercel, platform IP headers are trusted automatically. Enable `TRUST_PROXY_HEADERS=true` only behind a trusted reverse proxy that overwrites/sanitizes `X-Forwarded-For`/`X-Real-IP`. Never enable on direct public exposure without trusted proxy sanitization (IP spoofing / rate-limit bypass risk).
- **Fail-closed:** invalid budget/reservation config, missing Upstash in production, or backend unavailability blocks external LLM calls and returns safe 503.
