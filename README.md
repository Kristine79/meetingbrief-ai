# MeetingBrief — AI-протокол встреч

MeetingBrief — учебный fullstack-проект (портфолио): вставляете расшифровку встречи, сервис возвращает короткое резюме и список задач, извлечённых только из текста. У каждой задачи есть evidence-цитата для ручной проверки.

> AI может ошибаться. Результат нужно сверять с фрагментами расшифровки.

## Что умеет

- Анализ расшифровки встречи (RU/смешанный текст).
- Краткое резюме (1–2 предложения) по фактам из текста.
- Список задач: название, ответственный, срок, evidence-цитата.
- Пустой список задач — корректный результат (`tasks: []`).
- Состояния UI: пусто, загрузка, успех, ошибка, валидация, «без задач», устаревший результат.
- Копирование резюме/задач/всего результата и экспорт Markdown (локально в браузере).
- Демо-режим (переключатель состояний интерфейса без реальных AI-запросов) и обычный рабочий режим.

## Ограничения

- Нет БД, аккаунтов, истории, аналитики, фоновых задач.
- Текст расшифровки отправляется во внешний LLM-провайдер только при явном запуске анализа (server-side).
- Не вставляйте конфиденциальные данные без разрешения.
- Относительные сроки сохраняются как в тексте (календарно не вычисляются).
- Rate limit / budget guard — защита MVP, не гарантия глобальной квоты в serverless.
- Публичный production-деплой не выполнялся в рамках этого репозитория; production URL не заявляется.

## Стек и архитектура

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4, Lucide.
- **Валидация:** Zod 4 (вход/выход/структурированный ответ модели).
- **Сервер:** Route Handler `POST /api/analyze`, server-only конфиг/ключи, лимиты, budget guard, безопасные ошибки.
- **LLM:** server-only адаптеры (OpenAI-compatible / Gemini native). Ответ модели считается недоверенным: JSON parse → Zod → проверка evidence против транскрипта.
- **Тесты:** Vitest (unit/integration), Playwright (E2E, mock mode), ESLint, Prettier.

```mermaid
flowchart LR
  U[Пользователь] --> UI[Next.js UI]
  UI -->|POST /api/analyze| API[Route Handler]
  API --> V[Валидация + лимиты + budget guard]
  V --> S[analyzeMeeting]
  S --> P[LLM adapter (server-only)]
  P --> LLM[Внешний LLM API]
  LLM --> P --> S
  S --> EV[Zod + проверка evidence]
  EV --> UI
```

## Режимы

- **Рабочий режим (по умолчанию):** ввод транскрипта → «Составить протокол» → реальный запрос в `/api/analyze` (нужен настроенный провайдер и ключ).
- **Демо-режим:** верхняя панель состояний UI (Пусто/Черновик/Загрузка/Готово/Без задач/Ошибка/Устарело). Работает локально, без реальных AI-запросов. Ручные действия в форме возвращают в обычный режим.

## LLM-провайдер (DeepSeek V4 Flash через Dahl)

Подтверждённая локальная live-проверка (smoke A-001/A-006, исправленный промпт): **Dahl** (`deepseek-ai/DeepSeek-V4-Flash-0731`) — успешные структурированные ответы, задачи/ответственные/сроки/evidence корректны (см. `docs/evidence/p0.7-deepseek-live-acceptance.md`).

Также поддерживаются адаптеры/конфиг для SuperToken и Gemini (dev/evaluation). SuperToken в той же проверке вернул provider unavailable (см. evidence). Выбор провайдера — через server-only env (`.env.local`), ключи не коммитятся.

## Быстрый старт

```bash
npm install
cp .env.example .env.local
# заполните DAHL_API_KEY в .env.local (не коммитить)
npm run dev
```

Откройте http://localhost:3000.

## Переменные окружения

См. `.env.example`. Все LLM/ключи — server-only (без `NEXT_PUBLIC_*`).

| Переменная | Назначение |
|---|---|
| `LLM_PROVIDER` / `LLM_MODEL` / `LLM_BASE_URL` | Выбор провайдера/модели (allowlist в коде) |
| `DAHL_API_KEY` / `SUPERTOKEN_API_KEY` / `LLM_API_KEY` | API-ключи (server-only) |
| `LLM_FALLBACK_PROVIDER` | Опциональный fallback (только 429/503, 1 попытка) |
| `LLM_TIMEOUT_MS` / `LLM_MAX_OUTPUT_TOKENS` | Таймаут и лимит токенов |
| `MAX_TRANSCRIPT_LENGTH` | Макс. длина транскрипта |
| `RATE_LIMIT_*` / `AI_*` / `UPSTASH_*` | Rate limit / budget guard / circuit breaker |

## Команды

```bash
npm run dev            # dev-сервер
npm run build          # production build
npm run start          # запуск production-сборки
npm run lint           # ESLint
npm run typecheck      # TypeScript
npm run format:check   # Prettier check
npm run test           # unit + integration
npm run test:unit
npm run test:integration
npm run test:e2e       # Playwright (mock mode)
npm run check          # lint + typecheck + format + tests + build
```

## Тестирование

- **Unit/Integration (Vitest):** валидация, парсинг/проверка evidence, схемы, ошибки, rate limit/budget guard, провайдеры.
- **E2E (Playwright, Chromium, mock mode):** основные UI-сценарии, ошибки/retry, экспорт, mobile.
- **Evidence:** фактические артефакты live/mock проверок — в `docs/evidence/`.

## Безопасность и приватность

- Ключи LLM — только на сервере.
- Транскрипт не логируется; логи содержат только технические метаданные.
- Ответ API: `Cache-Control: no-store`.
- Подробнее: [SECURITY.md](SECURITY.md), [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md), [docs/PRIVACY.md](docs/PRIVACY.md).

## Структура

```text
src/
  app/                 # Next.js App Router, page/layout/api
  components/          # общие UI/brand
  features/meeting-analysis/
  lib/shared/          # схемы/типы/утилиты
  lib/server/          # LLM, анализ, HTTP, защита
tests/                 # unit, integration, e2e, fixtures
docs/                  # спецификации, ADR, evidence
```

## Документация

- [README.en.md](README.en.md)
- [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/API.md](docs/API.md)
- [docs/TESTING.md](docs/TESTING.md)
- [docs/ROADMAP.md](docs/ROADMAP.md)
- [CHANGELOG.md](CHANGELOG.md)

