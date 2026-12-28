# ADR 0002: LLM-провайдер через server-only адаптер

- Статус: Accepted
- Дата: 2026-05-07

## Контекст

Нужен бесплатный/доступный для MVP путь к LLM API, без ключа в клиенте. Нужна возможность позже заменить провайдера.

## Решение

- Провайдер по умолчанию: Groq, модель `openai/gpt-oss-120b`.
- Вызов через небольшой server-only OpenAI-compatible adapter (`fetch`).
- Allowlist provider/model/base URL из env; URL от клиента не принимается.
- Таймаут, ограничение ответа, нормализация ошибок.
- Mock provider только для dev/test.

## Альтернативы

- OpenAI SDK: больше зависимость, не даёт преимуществ для одного endpoint.
- Прямой вызов из клиента: утечка ключа (неприемлемо).

## Последствия

- Ключ защищён.
- Провайдер заменяем через adapter/config.

* Нужна ручная поддержка allowlist при добавлении провайдеров.

## Обновление P0.7 (актуальная конфигурация)

- Основной текущий провайдер: **Dahl** (`https://inference.dahl.global/v1`, модель `deepseek-ai/DeepSeek-V4-Flash-0731`).
- Groq остаётся одним из поддерживаемых адаптеров, но не является текущим основным провайдером.
- Fallback по умолчанию не активирован; при явной настройке резервный запрос возможен только для временных ошибок 429/503.

## Обновление P0.4-H (2026-12-27)

- Добавлен SuperToken (`https://std.ai.id/v1`, модель `supertoken/DeepSeek-V4-Flash-0731`) как OpenAI-compatible провайдер.
- Dahl (`https://inference.dahl.global/v1`, `deepseek-ai/DeepSeek-V4-Flash-0731`) добавлен как провайдер с provider-specific ключом.
- Поддержан configurable fallback: primary -> fallback только при временной недоступности (HTTP 429/503), максимум 1 резервная попытка, без циклов.
- Ключи: provider-specific (`SUPERTOKEN_API_KEY`, `DAHL_API_KEY`) с fallback на `LLM_API_KEY` для совместимости.
- Общий timeout сохраняется; токеновый бюджет резервируется с учётом обеих попыток.
