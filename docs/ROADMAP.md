# Roadmap

## P0.1 (сделано)

- MVP анализа расшифровки: summary + tasks + evidence.
- Валидация, safe errors, Groq adapter, mock mode.
- Unit/integration/E2E тесты, документация.

## P0.2 (следующий этап)

- История анализов (локально или БД) с явным управлением хранением.
- Авторизация/командный доступ.
- Экспорт в PDF/Notion/Jira.
- Улучшение quality-loop: golden set, rubric scoring, regression evals.
- Более строгая CSP (nonce), security headers hardening по результатам деплоя.
- Наблюдаемость (метрики latency/error rate) без логирования текста.
- Distributed rate limit (Upstash/Vercel KV) для production.

## P1

- Стриминг ответа.
- Загрузка файлов (VTT/TXT/DOCX) с безопасным парсингом.
- Диаризация спикеров и улучшение attribution.
- Мультиязычный UI и evals по языкам.
- Фоновые задачи/очередь для длинных транскриптов.

## P2

- Интеграции с календарём/таск-трекерами.
- Командные шаблоны протоколов.
- RBAC, аудит доступа, политики ретенции.
