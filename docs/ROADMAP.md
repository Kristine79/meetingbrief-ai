# Roadmap

## Реализованные функции (P0.1)

- MVP анализа расшифровки: summary + tasks + evidence.
- Zod-схемы и проверка evidence против исходного текста.
- Server-only Groq/Gemini/Dahl/SuperToken adapters и mock mode.
- Защита от prompt injection на уровне server prompt/validation.
- Upstash/memory rate limiting, token budget guard, concurrency control.
- Circuit breaker, kill switch и optional fallback-механизм.
- Markdown/clipboard, stale-result protection и undo clear.
- Interactive demo и адаптивный desktop/mobile UI.
- Unit/integration/E2E mock-тесты и evaluation fixtures.
- Компактный онбординг из 3 шагов и пользовательский FAQ.
- Интерактивная проверка evidence-цитат с подсветкой.
- Ручное уточнение ответственных и сроков с сохранением исходных значений.
- Экспорт в Word, PDF, Excel и Markdown из единого меню.
- Копирование результата в буфер обмена.
- Полная документация на русском и английском языках.

Fallback реализован и покрыт тестами; по умолчанию не активирован.

## P0.2 (следующий этап, пока не реализовано)

- История анализов с явным пользовательским управлением хранением.
- Авторизация и командный доступ.
- Экспорт в PDF/Notion/Jira.
- Расширение quality-loop: golden set, rubric scoring и regression evals.
- Строгие CSP/security headers по фактическому production-аудиту.
- Наблюдаемость latency/error rate без логирования текста.

P0.2 не считается выполненным только потому, что описан в roadmap.

## P1

- Стриминг ответа.
- Загрузка VTT/TXT/DOCX с безопасным парсингом.
- Диаризация спикеров и улучшение attribution.
- Мультиязычный UI и language-specific evals.
- Фоновые задачи/очереди для длинных транскриптов.

## P2

- Интеграции с календарём и таск-трекерами.
- Командные шаблоны протоколов.
- RBAC, аудит доступа и политики хранения.

## Приоритеты качества

- Расширить golden dataset и устранить нестабильные extraction-cases.
- Отдельно проверять Upstash production/smoke и fail-closed конфигурацию.
- Поддерживать live-arтефакты для конкретной модели и промпта, не выдавая их за гарантированный quality score.
- Не активировать paid/fallback provider без явного решения и separate confirmation.
