# ADR 0001: Простая модульная архитектура Next.js

- Статус: Accepted
- Дата: 2026-05-07

## Контекст

Нужен учебный MVP, который легко объяснить и поддерживать. Важны прозрачность границ, тестируемость и отсутствие overengineering.

## Решение

Использовать Next.js App Router с разделением на слои:

- UI/feature (`src/features/meeting-analysis`)
- server use-case (`src/lib/server/analysis`)
- LLM adapter (`src/lib/server/llm`)
- HTTP/infra (`src/lib/server/http`)
- shared contracts (`src/lib/shared`)

Одна API-ручка `POST /api/analyze`, без БД и очередей.

## Последствия

- Простая ментальная модель.
- Легко тестировать unit/integration.
- Понятно работодателю.

* Нет истории/фоновой обработки (осознанно вне P0.1).
