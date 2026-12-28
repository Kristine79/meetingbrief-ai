# Testing

## Стратегия

Пирамида тестов MVP:

1. **Unit** — чистая логика без сети и браузера.
2. **Integration** — реальный handler `POST /api/analyze` с fake/mock провайдером.
3. **E2E** — пользовательские сценарии в Chromium в отдельном mock-сервере.
4. **Evaluation fixtures** — golden/smoke-сценарии для проверки extraction качества и live-smoke по явному подтверждению.

Автоматические unit/integration/E2E-прогоны не выполняют внешние LLM-запросы. Live evaluation запускается вручную отдельно и не считается обычным результатом CI.

## Что покрыто

### Unit (`tests/unit`)

- request/LLM/public/error Zod-схемы и валидация.
- JSON parse, evidence matching и нормализация uncertain полей.
- server-only конфигурация провайдеров и fallback.
- OpenAI-compatible/Gemini/Dahl/SuperToken адаптеры.
- rate limit: окно, лимиты, независимые ключи, Upstash/memory backend.
- origin/proxy проверка и безопасный маппинг API-ошибок.
- daily token budget, concurrency lease, circuit breaker и kill switch.
- markdown export, clipboard helpers, mock provider и лимит тела запроса.

### Integration (`tests/integration`)

- контрольный success и пустой список задач;
- 400/415/413/405/403/429/502/503/504 и безопасные ошибки;
- evidence/schema mismatch;
- provider timeout, rate limit и circuit/budget сценарии;
- fallback provider сценарии без реальной сети;
- отсутствие секрета в ответах и логах.

### E2E (`tests/e2e`, Chromium)

- empty/loading/success/no-task/error/stale UI-состояния;
- validation и retry;
- copy/Markdown export;
- undo clear и stale-result protection;
- demo mode без реального анализа;
- mobile viewport и отсутствие horizontal overflow.
- evidence checking with highlighting;
- inline editing of assignee/deadline;
- export menu with all 4 formats;
- FAQ accordion and onboarding flow.

**Актуальное количество тестов:**
- Unit tests: 295 (21 файл)
- Integration tests: 33 (2 файла)
- E2E tests: 11 (1 файл)

## Команды

```bash
npm run test:unit
npm run test:integration
npm run test:e2e       # Playwright mock mode
npm run test
npm run evaluate       # dry-run; live только вручную
npm run check
```

## Evaluation fixtures

Golden/smoke fixtures находятся в `tests/evaluations/independent/`.

- По умолчанию evaluation runner выполняет dry-run или локальную валидацию без HTTP/LLM-вызовов.
- Live-прогон требует явную опцию подтверждения и отдельный сервер/provider-конфиг.
- Mock и E2E не считаются real LLM tests.
- Результаты live-проверок фиксируются в `docs/evidence/` и не должны интерпретироваться как гарантированный SLO качества.

## Фактический Dahl smoke-status

- Dahl и `deepseek-ai/DeepSeek-V4-Flash-0731` проверены локальным live-smoke для A-001/A-006 с исправленным промптом.
- Actual A-006 golden fixture: `Дедлайн проекта - 30 число. Сергей, нарисуй баннер к среде.` Ожидаются:
  - assignee: `Сергей`;
  - task: `нарисовать баннер`;
  - deadline: `среда`;
  - evidence: `Сергей, нарисуй баннер к среде`.
- Исторические записи о проваленном или нестабильном smoke не удаляются и сохраняют контекст качества/провайдера.
- Стабильный 100% extraction score не заявляется.

## Ограничения

- Автоматические E2E и integration используют mock/fake LLM, не реальный провайдер.
- Нет полной нагрузочной регрессии и полного автоматического accessibility-аудита.
- Upstash и production-секреты требуют отдельной проверки; unit/mock не подтверждают реальную production-конфигурацию.
- Качество live-модели зависит от конкретной модели, промпта, датасета и provider-side ошибок.
