# Architecture

## Цель

Простой, читаемый MVP без преждевременных абстракций: один продуктовый сценарий, одна API-ручка, один адаптер провайдера, явная проверка результата.

## Слои

```text
UI (React client)
  -> API Route (server boundary)
    -> Request validation / security checks
      -> Analysis service
        -> LLM provider adapter (текущий основной — Dahl)
          -> Dahl API
        <- raw JSON text
      <- Zod parse + evidence validation + normalization
    <- safe DTO / safe error
  <- render states
```

## Модули

- `src/app/*` — App Router, layout, страница, route handler.
- `src/features/meeting-analysis/*` — UI workspace, hook состояния, форматирование/clipboard/download.
- `src/lib/shared/*` — константы, схемы, типы, text utils (без секретов).
- `src/lib/server/llm/*` — конфиг провайдера, интерфейс, OpenAI-compatible adapter, mock, ошибки.
- `src/lib/server/analysis/*` — промпт, JSON schema, parse, evidence validation, use-case.
- `src/lib/server/http/*` — чтение body, origin/rate limit, ошибки, handler.

## Граница доверия

- Всё из браузера и от LLM считается недоверенным.
- Клиентская валидация — для UX; серверная — обязательная.
- Ключ провайдера читается только на сервере.

## Поток данных

1. Пользователь вводит transcript в client state.
2. Hook валидирует пустоту/лимит и отправляет `POST /api/analyze`.
3. Route handler проверяет method/origin/rate limit/content-type/body/JSON/schema/length.
4. `analyzeMeeting()` вызывает внешний LLM provider (текущий основной — Dahl, модель `deepseek-ai/DeepSeek-V4-Flash-0731`) со strict JSON schema.
5. Ответ парсится JSON.parse + Zod.
6. `validateAnalysisEvidence()` подтверждает `evidence` (и опционально assignee/deadline evidence) по нормализованному исходному тексту.
7. Сервер возвращает DTO с server-generated `id`; ошибки — нормализованные.

## Почему без БД

Для P0.1 не нужна история/аккаунты. MeetingBrief не хранит расшифровки и результаты, что уменьшает риск и объём MVP. При явном запуске анализа текст передаётся внешнему AI-провайдеру для обработки; условия хранения на стороне провайдера MeetingBrief не контролирует. См. ADR 0004 и `docs/PRIVACY.md`.

## Evidence strategy

- Evidence задачи не подтверждена → весь ответ отклоняется как `502 INVALID_AI_RESPONSE` (не молча удаляем задачу).
- Assignee/deadline не подтверждены → только поле становится `null`.
- Нормализация сравнения: Unicode NFC, пробелы, регистр, `ё/е`; имя проверяется по словам с простой падежной эвристикой.

## Конфигурация

- Allowlist провайдера/модели/base URL.
- `ENABLE_MOCK_LLM=true` работает только в development/test.
- Vercel-ограничение rate limit задокументировано.
