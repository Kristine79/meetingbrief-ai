# Testing

## Стратегия

Пирамида тестов для MVP:

1. **Unit** — быстрая проверка чистой логики (без сети/браузера).
2. **Integration** — реальный handler `POST /api/analyze` с fake/mock провайдером.
3. **E2E** — пользовательский сценарий в Chromium с mock mode.
4. **Evaluation fixtures** — набор синтетических сценариев для ручной/полуавтоматической проверки качества extraction.

Реальные запросы к Groq в автоматических тестах **не выполняются**.

## Что покрыто

### Unit (`tests/unit`)

- `transcript` — пустота/пробелы/лимит/trim/форматирование счётчика.
- `text` — нормализация, поиск цитаты, эвристика имени.
- `schemas` — request/LLM/public/error схемы, лишние поля, nullability.
- `parse-analysis` — JSON parse + schema mismatch.
- `validate-evidence` — контрольный пример, evidence mismatch → ошибка, assignee/deadline → null при неуверенности.
- `llm-config` — allowlist provider/model/base URL, env parsing.
- `openai-compatible` — маппинг HTTP ошибок, timeout/abort, невалидный ответ, отсутствие секретов в ошибках.
- `rate-limit` — окно, лимит, независимые ключи, env parsing.
- `origin` — same-origin/proxy/allowlist/невалидный origin.
- `markdown` — escaping, форматирование, имя файла.
- `read-body` — лимит bytes, UTF-8.
- `api-errors` — безопасный маппинг ошибок.
- `test-mock-provider` — mock только dev/test, маркеры.

### Integration (`tests/integration`)

- 200 контрольный пример (Friday в summary, не в дедлайнах задач).
- 200 пустой список задач.
- 400 пустой/пробельный/невалидный body/невалидный JSON.
- 415 неверный Content-Type.
- 413 большой body / длинный transcript.
- 405 неверный метод.
- 403 чужой Origin.
- 429 rate limit.
- 502 невалидный JSON от LLM / schema mismatch / evidence not found.
- 429/503/504 ошибки провайдера.
- 500 безопасная ошибка без утечки секрета.
- Логи содержат только безопасные метаданные.

### E2E (`tests/e2e`, Chromium)

- Загрузка, пустое состояние.
- Пустой submit → ошибка, сетевой запрос не отправлен.
- Успешный анализ контрольного примера, задачи, assignee, «Срок не указан», evidence раскрывается.
- Ошибка провайдера: сообщение, текст сохранён, retry восстанавливает результат.
- Mobile viewport: нет горизонтального overflow, пустой и success экраны.
- Копирование, экспорт `.md`, stale-state после редактирования.
- Пустой список задач.

## Команды

```bash
npm run test:unit
npm run test:integration
npm run test:e2e
npm run test
```

## Evaluation fixtures

Папка: `tests/fixtures/evaluations/` — 22 JSON-сценария (синтетические).  
Runner: `npm run evaluate`.

Режимы:

- По умолчанию: dry-run/валидация фикстур без сетевых вызовов.
- `--live --confirm-live`: реальный прогон через настроенный провайдер (только вручную, не в CI).

## P0.1.1 стабилизация (факт)

- Playwright запускает чистый dev-сервер (`reuseExistingServer` только при `E2E_REUSE_SERVER=true`), отдельный порт по умолчанию `3102`.
- Тест `FAIL_ONCE` использует уникальный суффикс текста, чтобы не зависеть от предыдущих прогонов.
- Два полных последовательных прогона E2E (чистый процесс): **5/5 PASS** и **5/5 PASS**.

## Ограничения

- E2E и integration используют mock/fake LLM, не реальный Groq.
- Live smoke Groq: 1 запрос выполнен, получен `401` (ключ отклонён провайдером); успешная реальная AI-интеграция не подтверждена.
- Нет нагрузочных тестов и полного accessibility-аудита автоматикой (только базовые проверки).
