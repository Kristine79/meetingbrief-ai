# RESPONSIVE AUDIT — MeetingBrief

Дата: 2026-12-29  
Область: responsive/layout аудит и точечные исправления (P0.1)  
Production reference: https://meetingbrief-ai-eight.vercel.app/ (указан в задаче; проверки выполнялись локально на текущем исходнике)

## Статус

**CONDITIONAL PASS**

Подтверждённые layout-дефекты адаптивности исправлены. Горизонтальное переполнение на проверенных viewport’ах не обнаружено после фикса. Полные локальные проверки (lint/typecheck/unit/integration/e2e/build/git diff --check) проходят. Остались ограничения по непроверенным в реальном браузере сценариям (см. ниже).

## Что проверено

### Страницы / состояния
- `/` (главная, пустое состояние).
- `/demo` (демо-режим).
- Демо-состояния: пусто, черновик, загрузка, готово, без задач, ошибка, устарело.
- Успешный результат с раскрытой цитатой и проверкой источника.
- Редактирование ответственного/срока (inline).
- Меню экспорта (открытое состояние, позиция в viewport).
- Меню копирования (открытое состояние).
- FAQ (раскрытие/сворачивание).
- Длинный текст в textarea (стресс-тест контента).

### Viewport’ы (Playwright)
- Mobile: 320x640, 360x800, 375x812, 390x844, 414x896, 430x932.
- Tablet: 768x1024, 820x1180, 1024x768.
- Laptop: 1280x720, 1366x768, 1440x900, 1536x864.
- Desktop: 1920x1080, 2560x1440.

### Дополнительно
- Длинный неразрывный токен/URL в транскрипте (стресс-контент) — без горизонтального overflow после фикса.
- Проверка позиционирования export dropdown: меню остаётся в пределах viewport на 320/360/390/414/768/1024.
- Проверка touch/keyboard-доступности на уровне кода: глобальный `:focus-visible`, существующие min-height для контролов, Escape для export menu; для copy dropdown добавлен Escape handler.

## Обнаруженные дефекты и первопричины

| Приоритет | Дефект | Первопричина | Где |
|---|---|---|---|
| P0 | На мобильных карточки рабочего пространства (транскрипт/результат) визуально прилипали к границам: отсутствовал базовый горизонтальный/вертикальный padding на `<sm`. | В `TranscriptPanel` и `ResultPanel` использовался только `sm:p-7`; базовый padding не задан. | `src/features/meeting-analysis/components/TranscriptPanel.tsx`, `src/features/meeting-analysis/components/ResultPanel.tsx` |
| P1 | Риск переполнения/ломания шапки на узких экранах (особенно `/demo`, кнопка «Рабочий режим») из-за отсутствия переноса и запрета сжатия. | Header container был `flex` без `flex-wrap`; правый блок и ссылка не имели защитных `shrink/min-width/nowrap` правил. | `src/features/meeting-analysis/components/MeetingWorkspace.tsx` |
| P1 | Длинные неразрывные строки (длинные слова/URL/длинные значения) могли создавать переполнение в текстовых блоках. | Для `summary-text`, `task-title`, `quote-text`, `text-body` не было `overflow-wrap: anywhere`. | `src/app/globals.css` |
| P2 | Копирующее dropdown-меню могло выходить за левый край на узких экранах. | Меню было позиционировано как `absolute right-0 w-48` без mobile-safe привязки/ограничения ширины. | `src/features/meeting-analysis/components/ResultActions.tsx` |
| P2 | Export dropdown имел фиксированную ширину 270px без адаптивного ограничения под очень узкий viewport. | В `ExportMenu` ширина меню задавалась константой и не клампилась по `window.innerWidth`. | `src/features/meeting-analysis/components/ExportMenu.tsx` |
| P2 | Маленькая touch-target у кнопки закрытия проверки источника (32x32). | Класс `h-8 w-8` на icon-only кнопке. | `src/features/meeting-analysis/components/TranscriptPanel.tsx` |

## Исправления

- Добавлен базовый padding для панелей транскрипта/результата через существующие дизайн-токены: `px-[var(--pane-pad-x)] py-[var(--pane-pad-y)]` (сохраняет адаптивные значения из `globals.css`).
- Шапка сделана безопасной на узких экранах: `flex-wrap`, `gap-x/gap-y`, `min-w-0` для бренд-блока, `shrink-0/whitespace-nowrap` для action-кнопки.
- Добавлен `overflow-wrap: anywhere` для ключевых текстовых классов (`summary-text`, `task-title`, `quote-text`, `text-body`) для безопасного переноса длинных токенов.
- Copy dropdown: mobile-safe позиционирование (`left-0 sm:left-auto sm:right-0`) + `max-w-[calc(100vw-2rem)]`; добавлен Escape handler (blur внутри контейнера) для закрытия по клавиатуре.
- Export dropdown: ширина клампится по viewport (`min(270, viewportWidth - 16)`), позиция считается по фактической ширине.
- Кнопка закрытия проверки источника увеличена до `h-9 w-9`.

## Изменённые файлы

- `src/features/meeting-analysis/components/MeetingWorkspace.tsx` — безопасная шапка (wrap/min-width/nowrap).
- `src/features/meeting-analysis/components/TranscriptPanel.tsx` — базовый padding панели; увеличена touch-target кнопки закрытия источника.
- `src/features/meeting-analysis/components/ResultPanel.tsx` — базовый padding панели.
- `src/features/meeting-analysis/components/ResultActions.tsx` — безопасное позиционирование copy dropdown + Escape.
- `src/features/meeting-analysis/components/ExportMenu.tsx` — viewport-safe ширина/позиция export dropdown.
- `src/app/globals.css` — `overflow-wrap: anywhere` для текстовых классов.
- `tests/e2e/meeting-analysis.spec.ts` — добавлен regression-тест (mobile padding, long content, доп. viewport’ы).
- `docs/audits/RESPONSIVE-AUDIT.md` — этот отчёт.
- `docs/audits/_before/*`, `docs/audits/_after/*` — скриншоты аудита (до/после).

## Результаты по viewport’ам (после фикса)

Проверка `document.scrollWidth <= clientWidth + 1` (Playwright):

| Viewport | Home empty | Demo empty | Demo draft/loading/success/noTasks/error/stale | Evidence/edit/source/export/copy | FAQ open | Long content |
|---|---:|---:|---:|---:|---:|---:|
| 320x640 | OK | OK | OK | OK (evidence/source/edit/export/copy) | OK | OK |
| 360x800 | OK | OK | — | OK (interactive set) | — | — |
| 375x812 | OK | OK | — | — | — | — |
| 390x844 | OK | OK | OK | OK (interactive set) | OK | OK |
| 414x896 | OK | OK | — | OK (interactive set) | — | — |
| 430x932 | OK | OK | — | — | — | — |
| 768x1024 | OK | OK | OK | OK (interactive set) | OK | — |
| 820x1180 | OK | OK | — | — | — | — |
| 1024x768 | OK | OK | — | OK (interactive set) | — | — |
| 1280x720 | OK | OK | — | — | — | — |
| 1366x768 | OK | OK | — | — | — | — |
| 1440x900 | OK | OK | OK | — | — | — |
| 1536x864 | OK | OK | — | — | — | — |
| 1920x1080 | OK | OK | — | — | — | — |
| 2560x1440 | OK | OK | — | — | — | — |

Дополнительно (export menu in viewport): 320/360/390/414/768/1024 — OK.

## Скриншоты до/после

### До (локальный dev server, порт 3200, состояние окружения до правок)
Папка: `docs/audits/_before/`
- `home-empty-320x640.png` ... `home-empty-2560x1440.png`
- `demo-empty-320x640.png`, `demo-draft-320x640.png`, `demo-loading-320x640.png`, `demo-success-320x640.png`, `demo-noTasks-320x640.png`, `demo-error-320x640.png`, `demo-stale-320x640.png`
- Аналогичные demo-состояния для 390x844, 768x1024, 1440x900
- `demo-success-evidence-320x640.png`, `demo-success-edit-320x640.png`, `demo-success-export-open-320x640.png`, `demo-success-copy-open-320x640.png` (+ 390/768)
- `demo-faq-open-320x640.png`, `demo-faq-open-390x844.png`
- `demo-longtext-320x640.png`, `demo-longtext-390x844.png`

### После (production build текущего исходника, порт 3102)
Папка: `docs/audits/_after/`
- `home-empty-320x640.png` ... `home-empty-2560x1440.png`
- `demo-empty|draft|loading|success|noTasks|error|stale` для 320/390/768/1440
- `demo-evidence-*`, `demo-source-*`, `demo-edit-*`, `demo-export-open-*`, `demo-copy-open-*` для 320/360/390/414/768/1024
- `demo-faq-open-320x640.png`, `demo-faq-open-390x844.png`, `demo-faq-open-768x1024.png`
- `demo-longtext-320x640.png`, `demo-longtext-390x844.png`
- `issues.json` — результат автоматизированного overflow/viewport-check (TOTAL ISSUES = 0)

## Проверки

Выполнено:
- `npm run lint` — PASS
- `npm run typecheck` — PASS
- `npm run test:unit` — PASS (21 files, 296 tests)
- `npm run test:integration` — PASS (2 files, 33 tests)
- `npm run test:e2e` — PASS (11 tests)
- `npm run test:e2e -- --grep "responsive audit: mobile panel padding"` — PASS (1 test, добавленный regression)
- `npm run build` — PASS
- `git diff --check` — PASS

## Ограничения / что не проверялось

- Реальный browser zoom 80/90/100/125/150/200% в GUI-браузере не автоматизировался отдельным сценарием (Playwright viewport emulation не эквивалентен zoom браузера). Layout проверен на широком наборе viewport’ов и через responsive CSS tokens.
- Реальная мобильная клавиатура / portrait-landscape на физическом устройстве не проверялись; landscape покрыт частично (1024x768) и desktop viewports.
- Визуальная приёмка выполнена по сгенерированным Playwright-скриншотам (до/после) и DOM-метрикам; ручной просмотр в интерактивном браузере пользователем не выполнялся этим запуском.
- Реальные LLM-запросы не выполнялись (demo/mock-only). API/Redis/провайдеры/бизнес-логика не менялись.
- `before`-скриншоты сняты с уже запущенного локального dev server (порт 3200, существовавший в окружении); `after` — с production build текущего исходника. Для подтверждения отсутствия overflow после фикса использовался after-build.

## Итог

**CONDITIONAL PASS** — подтверждённые responsive-дефекты устранены точечно, регрессии покрыты тестом, обязательные проверки проходят. Для полного sign-off рекомендуется быстрая ручная визуальная проверка на реальном iPhone/Android viewport + browser zoom в GUI.
