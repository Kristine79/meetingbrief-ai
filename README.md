# MeetingBrief — AI-протокол встреч

MeetingBrief — учебный fullstack-проект для портфолио. Вставьте расшифровку встречи, и сервис сформирует краткое резюме и проверяемый список задач только по фактам исходного текста. У каждой задачи есть evidence-цитата для ручной проверки.

- **Production:** https://meetingbrief-ai-eight.vercel.app/
- **Интерактивное демо:** https://meetingbrief-ai-eight.vercel.app/demo

![Рабочий интерфейс MeetingBrief](docs/screenshots/demo-success-desktop.png)

> AI может ошибаться. Результат нужно сверять с фрагментами расшифровки.

## Что умеет

- Анализ русской и смешанной расшифровки встречи.
- Краткое резюме (1–2 предложения) по фактам текста.
- Задачи с названием, ответственным, сроком и evidence-цитатой.
- Корректный пустой результат (`tasks: []`).
- Состояния UI: пусто, загрузка, успех, ошибка, валидация, без задач, устаревший результат.
- Копирование резюме, задач или полного результата и экспорт Markdown.
- Интерактивное demo-состояние без реальных AI-запросов; рабочий режим остаётся доступен.
- Адаптивный интерфейс и защита старого результата при изменении или очистке ввода.

## Сверх требований задания

Фактически реализованные инженерные возможности:

- **Structured Output + Zod:** строгие схемы для запроса, ответа модели и публичного API.
- **Evidence-based extraction:** результат привязывается к цитатам из исходного транскрипта.
- **Защита от prompt injection:** входные данные отделяются от системных инструкций, а текст пользователя не считается инструкцией.
- **Server-only API keys:** ключи провайдеров читаются только сервером; клиентские переменные не используются.
- **Upstash distributed rate limiting:** опциональный распределённый backend в production; локально доступен memory backend.
- **Token Budget Guard:** резервирование дневного бюджета и проверка лимита вывода перед анализом.
- **Concurrency Control:** ограничение одновременных AI-запросов с lease-механизмом.
- **Circuit Breaker и Kill Switch:** временное закрытие провайдера при серии ошибок и аварийное отключение запросов.
- **Сменные провайдеры:** поддержка Groq, Gemini, Dahl и SuperToken через server-only адаптеры и allowlist.
- **Опциональный fallback:** механизм резервной попытки для временных 429/503 реализован и покрыт тестами, но в production не активирован без явного `LLM_FALLBACK_PROVIDER`.
- **Markdown export и clipboard:** локальное скачивание Markdown и копирование в буфер обмена.
- **Stale result protection и undo clear:** изменение или очистка ввода переводит старый ответ в устаревшее состояние с возможностью отменить очистку.
- **Интерактивный demo mode:** локальный обзор UI-состояний без передачи текста провайдеру.
- **Адаптивный авторский дизайн:** собственная компонента и адаптивная вёрстка для desktop/mobile.
- **Автоматизированные тесты:** unit, integration, Playwright/mock E2E и evaluation fixtures с отдельным live-прогоном.

## Ограничения

- Нет БД, аккаунтов, истории, аналитики и фоновых задач.
- Текст расшифровки отправляется во внешний LLM-провайдер только при явном запуске анализа.
- Не вставляйте конфиденциальные данные без разрешения.
- Относительные сроки сохраняются как в тексте; календарные даты не вычисляются.
- Ограничения cost/rate protection выполняются конфигурацией окружения и не гарантируют глобальную квоту между произвольными serverless-инстансами без Upstash.
- Строгая схема и evidence-проверка снижают риск выдумок, но не дают 100%-ную гарантию отсутствия галлюцинаций.
- Основной текущий провайдер — Dahl с моделью `deepseek-ai/DeepSeek-V4-Flash-0731`; фактическую production-конфигурацию окружения Vercel можно проверить только в самом Vercel, ключи и конфигурация в репозиторий не публикуются.

## Стек и архитектура

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS 4, Lucide React.
- **Валидация:** Zod 4 для входа, выходного API и структурированного ответа модели.
- **Сервер:** Route Handler `POST /api/analyze`, server-only env, лимиты, budget guard, safe errors.
- **LLM:** OpenAI-compatible и Gemini-native адаптеры. Ответ считается недоверенным: JSON parse → Zod validation → evidence validation.

```mermaid
flowchart LR
  U[Пользователь] --> UI[Next.js UI]
  UI -->|POST /api/analyze| API[Route Handler]
  API --> V[Валидация + лимиты + guards]
  V --> S[analyzeMeeting]
  S --> P[Server-only LLM adapter]
  P --> LLM[Внешний LLM API]
  LLM --> P --> S
  S --> EV[Zod + проверка evidence]
  EV --> UI
```

## Ключевые решения и компромиссы

- **Надёжный контракт вместо свободного текста:** Zod и evidence-проверка дают предсказуемый API, но могут отклонить формально корректный ответ модели при непроверяемой цитате.
- **Серверный слой безопасности:** ключи и лимиты не попадают в браузер. Платой является необходимость внимательно поддерживать production-секреты и fail-closed конфигурацию.
- **Провайдерная абстракция:** смена провайдера изолирована адаптером, однако качество extraction всё равно зависит от модели и промпта.
- **Memory vs. Upstash:** memory-limit прост для local/dev, а Upstash нужен для общего serverless-состояния. В production Upstash должен быть настроен и тестироваться отдельно.
- **Mock/demo для UI:** автоматические UI-тесты стабильны без сетевых расходов, но mock/E2E нельзя считать реальной проверкой качества LLM.

## Режимы

- **Рабочий режим:** ввод транскрипта → «Составить протокол» → анализ через `/api/analyze` при настроенном провайдере и ключе.
- **Демо-режим:** `/demo` и панель состояний `Пусто/Черновик/Загрузка/Готово/Без задач/Ошибка/Устарело`. Данные локальные, реальные AI-запросы не выполняются.

## LLM-провайдеры и Dahl

Основной текущий провайдер — Dahl с моделью `deepseek-ai/DeepSeek-V4-Flash-0731`. Адаптеры также поддерживают Groq, Gemini и SuperToken; выбор провайдера и модели задаётся server-only переменными окружения.

Подтверждённый локальный live-smoke для Dahl с исправленным промптом завершился HTTP 200 для кейсов A-001/A-006. Фактическая A-006 в golden dataset требует задачу «нарисовать баннер» с ответственным «Сергей», сроком «среда» и evidence «Сергей, нарисуй баннер к среде». Артефакт: `docs/evidence/p0.7-deepseek-live-acceptance.md`. Это не гарантирует стабильное качество провайдера на всех сценариях.

## Требования

- Node.js `>=22.12.0` (проверяется `engines` в `package.json`).
- npm.
- Для локального mock/demo реальный LLM-ключ не нужен.
- Для реального анализа нужен ключ выбранного провайдера в server-only env.

## Local/Production запуск

### Локально

```bash
npm install
cp .env.example .env.local
# Настройте server-only ключ провайдера и параметры защиты.
npm run dev
```

Откройте http://localhost:3000; интерактивный demo доступен по http://localhost:3000/demo.

Для тестового режима UI можно включить только локально `ENABLE_MOCK_LLM=true`; production-окружение mock не включает.

### Production

Настройте переменные на сервере/Vercel: выбранный провайдер и ключ, `AI_REQUESTS_ENABLED=true`, положительный `AI_DAILY_TOKEN_BUDGET`, согласованные лимиты токенов и Upstash при distributed mode.

Соберите и запустите локально production-сборку:

```bash
npm run build
npm run start
```

Production-деплой выполняется отдельно с явной проверкой project ID, production-домена и GitHub branch.

## Переменные окружения

Полный шаблон: `.env.example`. Все ключи и настройки провайдера должны быть server-only, без `NEXT_PUBLIC_*`.

| Переменная                                            | Назначение                                                        |
| ----------------------------------------------------- | ----------------------------------------------------------------- |
| `LLM_PROVIDER` / `LLM_MODEL` / `LLM_BASE_URL`         | Провайдер и модель (allowlist)                                    |
| `DAHL_API_KEY` / `SUPERTOKEN_API_KEY` / `LLM_API_KEY` | Server-only ключи провайдера                                      |
| `LLM_FALLBACK_PROVIDER`                               | Опциональный fallback для 429/503, но не активирован по умолчанию |
| `LLM_TIMEOUT_MS` / `LLM_MAX_OUTPUT_TOKENS`            | Таймаут и лимит вывода                                            |
| `MAX_TRANSCRIPT_LENGTH`                               | Максимальная длина транскрипта                                    |
| `RATE_LIMIT_*` / `AI_*`                               | Rate, concurrency, token budget и circuit breaker                 |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Distributed rate limit/budget в production                        |
| `ALLOWED_ORIGINS` / `TRUST_PROXY_HEADERS`             | Ограничение origin и доверенные proxy-заголовки                   |

## Команды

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
npm run test:e2e       # Playwright, mock mode
npm run evaluate        # dry-run evaluation fixtures; live только вручную
npm run check
```

## Фактический статус тестирования

- **Unit/Integration (Vitest):** схема, parser, evidence, HTTP-ошибки, provider/fallback, rate limits, budget/concurrency/circuit и mock mode.
- **E2E (Playwright, Chromium):** mock-сценарии UI, retry, export/clipboard, stale-state и mobile.
- **Mock/E2E не являются real LLM-тестами.** Они проверяют поведение приложения с детерминированным provider.
- **Evaluation fixtures:** используются для ручного/semi-automated quality-loop. Live-прогон выполняется только явно и не входит в обычный CI.
- **Актуальные ограничения Dahl:** отдельные live-smoke подтверждают только конкретные кейсы и условия промпта; стабильная качество-покрытие 100% не подтверждена.

Подробнее: [docs/TESTING.md](docs/TESTING.md), [docs/evidence](docs/evidence/).

## Безопасность и приватность

- Ключи LLM находятся только на сервере.
- MeetingBrief не сохраняет расшифровки: нет БД, истории и аккаунтов; текст не записывается в логи приложения и не сохраняется в browser storage.
- При явном запуске анализа расшифровка передаётся внешнему AI-провайдеру (основной — Dahl) для обработки. MeetingBrief не контролирует и не гарантирует условия хранения данных на стороне провайдера; не вставляйте конфиденциальные данные без разрешения.
- Ответ API использует `Cache-Control: no-store`.
- Подробнее: [docs/PRIVACY.md](docs/PRIVACY.md), [SECURITY.md](SECURITY.md), [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).

## Планы дальнейшего развития

Ближайший P0.2 не включён в проект автоматически. Возможные следующие шаги:

- История с явным пользовательским управлением хранением.
- Авторизация и командный доступ.
- Расширение export-интеграций.
- Расширение golden dataset и regression evaluation.
- Более строгие security headers и наблюдаемость.
- Файловый ввод и улучшение attribution.

Текущий фокус и статус: [docs/ROADMAP.md](docs/ROADMAP.md).

## Документация

- [README.en.md](README.en.md)
- [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/API.md](docs/API.md)
- [docs/TESTING.md](docs/TESTING.md)
- [docs/ROADMAP.md](docs/ROADMAP.md)
- [CHANGELOG.md](CHANGELOG.md)
