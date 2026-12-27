# API

## POST `/api/analyze`

Анализирует расшифровку встречи и возвращает краткое резюме и задачи.

### Request

- Method: `POST`
- Header: `Content-Type: application/json`
- Body:

```json
{
  "transcript": "Текст встречи..."
}
```

Правила:

- тело должно быть JSON-объектом строго с полем `transcript` (string);
- пустая/пробельная строка → 400;
- слишком длинный текст → 413;
- слишком большое тело запроса → 413;
- неверный Content-Type → 415.

### Success response — `200`

```json
{
  "summary": "Команда договорилась выпустить первую версию в пятницу.",
  "tasks": [
    {
      "id": "uuid",
      "title": "Подготовить макет",
      "assignee": "Аня",
      "deadline": null,
      "evidence": "Аня подготовит макет"
    }
  ]
}
```

Контракт:

- `summary: string`
- `tasks: Task[]`
- `Task`: `{ id, title, assignee, deadline, evidence }`
- `assignee`/`deadline` — строка или `null` (не пустая строка)
- `evidence` — короткая цитата из исходной расшифровки
- если задач нет: `tasks: []`
- `id` генерируется на сервере

### Error response

```json
{
  "error": {
    "code": "INVALID_INPUT",
    "message": "Понятное сообщение"
  },
  "requestId": "uuid"
}
```

### Коды ошибок

| HTTP | code                     | Когда                                                   |
| ---: | ------------------------ | ------------------------------------------------------- |
|  400 | `INVALID_INPUT`          | Невалидный JSON, неверная форма тела, пустой transcript |
|  403 | `FORBIDDEN_ORIGIN`       | Origin браузерного запроса не разрешён                  |
|  405 | `METHOD_NOT_ALLOWED`     | Не POST                                                 |
|  413 | `INPUT_TOO_LARGE`        | Слишком большое тело или слишком длинный transcript     |
|  415 | `UNSUPPORTED_MEDIA_TYPE` | Не `application/json`                                   |
|  429 | `RATE_LIMITED`           | Превышен лимит запросов (приложение или провайдер)      |
|  502 | `INVALID_AI_RESPONSE`    | Ответ LLM невалидный/не подтверждён evidence            |
|  503 | `PROVIDER_UNAVAILABLE`   | LLM недоступен/не настроен                              |
|  504 | `PROVIDER_TIMEOUT`       | Таймаут LLM                                             |
|  500 | `INTERNAL_ERROR`         | Неожиданная ошибка                                      |

### Заголовки ответа

- `Content-Type: application/json; charset=utf-8`
- `Cache-Control: no-store`
- `X-Request-Id: <id>`
- `Retry-After` / `X-RateLimit-Remaining` / `X-RateLimit-Limit` — при rate limit (когда применимо)

### Безопасность

- Нет stack trace, сырых ответов провайдера, ключей и текста встречи в ответах/логах.
- Origin-проверка для браузерных запросов (best-effort CSRF defense-in-depth).
- Rate limit в памяти процесса (MVP).
- Transcript не логируется.
