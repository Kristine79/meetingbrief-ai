# Screenshots

Эти скриншоты сняты Playwright в **mock-режиме** (`ENABLE_MOCK_LLM=true`), без реальных запросов к AI-провайдеру (включая Dahl).

- `desktop-empty.png` — desktop 1440, пустое состояние.
- `desktop-success.png` — desktop 1440, успешный результат (mock).
- `desktop-error.png` — desktop 1440, состояние ошибки (mock).
- `mobile-empty.png` — mobile 390, пустое состояние.
- `mobile-success.png` — mobile 390, успешный результат (mock).
- `final-first-screen-desktop.png` — desktop 1440, первый экран: заголовок и компактный онбординг из трёх шагов.
- `final-edit-inline.png` — inline-редактор срока в карточке задачи.
- `final-edit-task.png` — карточки с пометкой «Уточнено вручную» и кнопкой «Вернуть исходное».
- `final-evidence-source.png` — проверка источника: выделение цитаты в поле и подсвеченный контекст.
- `final-export-menu.png` — открытое меню экспорта (Word, PDF, Excel, Markdown).
- `final-faq-desktop.png` — FAQ на desktop 1440 с открытыми вопросами.
- `final-faq-mobile.png` — FAQ на mobile 390 с открытыми вопросами.

Скачанные в E2E файлы экспорта сохраняются локально в `docs/exports/` (каталог исключён из git).

Скриншоты подтверждают UI-состояния и вёрстку, но **не являются доказательством реальной AI-интеграции**. Результат live smoke зафиксирован в финальном отчёте.
