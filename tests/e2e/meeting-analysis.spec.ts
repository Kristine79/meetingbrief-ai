import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Download, type Page } from "@playwright/test";
import ExcelJS from "exceljs";
import { strFromU8, unzipSync } from "fflate";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const CONTROL =
  "Договорились выпустить первую версию в пятницу.\nАня подготовит макет, Борис проверит форму.";

const EXAMPLE_FRAGMENT = "Встреча по подготовке запуска личного кабинета";

const EXPORTS_DIR = path.resolve("docs/exports");
const SCREENSHOTS_DIR = path.resolve("docs/screenshots");

/** Ожидаемое имя файла на локальную дату запуска: MeetingBrief-YYYY-MM-DD.ext. */
function expectedFilename(ext: "docx" | "pdf" | "xlsx" | "md", date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `MeetingBrief-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.${ext}`;
}

function trackAnalyzeRequests(page: Page): string[] {
  const calls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/analyze")) calls.push(`${request.method()} ${request.url()}`);
  });
  return calls;
}

async function gotoHome(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Расшифровка встречи" })).toBeVisible();
}

async function runControlAnalysis(page: Page) {
  await page.getByLabel("Текст расшифровки встречи").fill(CONTROL);
  await page.getByRole("button", { name: "Составить протокол" }).click();
  await expect(page.getByRole("heading", { name: "Подготовить макет" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Проверить форму" })).toBeVisible();
}

function taskCard(page: Page, title: string) {
  return page
    .locator("li")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

function exportTrigger(page: Page) {
  return page.locator("#export-menu-trigger");
}

function resultPanel(page: Page) {
  return page.locator('section[aria-labelledby="result-heading"]');
}

/** Текст из буфера обмена с нормализованными переносами строк (на Windows — CRLF). */
async function readClipboard(page: Page): Promise<string> {
  return page.evaluate(async () => (await navigator.clipboard.readText()).replace(/\r\n/g, "\n"));
}

async function downloadFromMenu(page: Page, itemName: RegExp): Promise<Download> {
  const trigger = exportTrigger(page);
  await expect(trigger).toBeEnabled();
  await trigger.click();
  const menu = page.getByRole("menu", { name: "Экспорт протокола" });
  await expect(menu).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    menu.getByRole("menuitem", { name: itemName }).click(),
  ]);
  return download;
}

async function extractPdfPages(bytes: Uint8Array): Promise<{ pageCount: number; pages: string[] }> {
  const loadingTask = getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const pdfPage = await pdf.getPage(pageNumber);
    const content = await pdfPage.getTextContent();
    pages.push(
      content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim(),
    );
  }
  const pageCount = pdf.numPages;
  await loadingTask.destroy();
  return { pageCount, pages };
}

async function expectNoOverflow(page: Page, label: string) {
  const metrics = await page.evaluate(() => {
    const el = document.documentElement;
    return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
  });
  expect(
    metrics.scrollWidth,
    `${label}: горизонтальное переполнение (${metrics.scrollWidth} > ${metrics.clientWidth})`,
  ).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

test.describe("MeetingBrief", () => {
  test("desktop: онбординг, пустое состояние, валидация, успешный анализ контрольного примера, evidence", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1100 });
    const analyzeCalls = trackAnalyzeRequests(page);
    await gotoHome(page);

    // Онбординг: три шага, ссылка на демо и отсутствие автозапуска анализа.
    const onboarding = page.locator('section[aria-labelledby="onboarding-heading"]');
    await expect(onboarding).toBeVisible();
    await expect(onboarding.locator("ol > li")).toHaveCount(3);
    await expect(onboarding.getByText("Вставьте текст встречи", { exact: true })).toBeVisible();
    await expect(onboarding.getByText("Запустите AI-анализ", { exact: true })).toBeVisible();
    await expect(
      onboarding.getByText("Проверьте и скачайте протокол", { exact: true }),
    ).toBeVisible();
    const demoLink = onboarding.getByRole("link", { name: /Попробовать демо/ });
    await expect(demoLink).toBeVisible();
    await expect(demoLink).toHaveAttribute("href", "/demo");
    expect(analyzeCalls).toHaveLength(0);

    await expect(page.getByText("Здесь появится протокол")).toBeVisible();
    await expect(page.getByRole("button", { name: "Составить протокол" })).toBeVisible();
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "final-first-screen-desktop.png") });
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "desktop-empty.png"),
      fullPage: true,
    });

    // Пустой submit не отправляет запрос.
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(
      page.getByText("Вставьте расшифровку встречи — поле не может быть пустым"),
    ).toBeVisible();
    expect(analyzeCalls).toHaveLength(0);

    // Успешный анализ контрольного примера (через mock).
    await runControlAnalysis(page);

    await expect(
      page
        .getByText("Команда договорилась выпустить первую версию в пятницу.", { exact: true })
        .first(),
    ).toBeVisible();
    await expect(page.getByText("Аня", { exact: true })).toBeVisible();
    await expect(page.getByText("Борис", { exact: true })).toBeVisible();
    await expect(page.getByText("Не указан").first()).toBeVisible();
    await expect(page.getByText("2 задачи", { exact: true })).toBeVisible();
    await expect(resultPanel(page).getByText("Уточнено вручную")).toHaveCount(0);
    expect(analyzeCalls).toHaveLength(1);

    // Evidence раскрывается по клику.
    const evidenceButtons = page.getByRole("button", { name: "Фрагмент встречи" });
    await expect(evidenceButtons).toHaveCount(2);
    await evidenceButtons.nth(0).click();
    await expect(page.getByText("«Аня подготовит макет»")).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "desktop-success.png"),
      fullPage: true,
    });
  });

  test("desktop: ошибка, сохранение текста, ручной retry и восстановление", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    await gotoHome(page);

    // Уникальный суффикс, чтобы маркер FAIL_ONCE сработал один раз даже при повторных прогонах.
    const text = `${CONTROL}\nКомментарий: прогон ${Date.now()}\n[MOCK:FAIL_ONCE]`;
    await page.getByLabel("Текст расшифровки встречи").fill(text);
    await page.getByRole("button", { name: "Составить протокол" }).click();

    await expect(
      page.getByRole("heading", { name: "Не удалось составить протокол" }),
    ).toBeVisible();
    await expect(page.getByLabel("Текст расшифровки встречи")).toHaveValue(text);
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "desktop-error.png"),
      fullPage: true,
    });

    await page.getByRole("button", { name: "Повторить анализ" }).click();
    await expect(
      page
        .getByText("Команда договорилась выпустить первую версию в пятницу.", { exact: true })
        .first(),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Подготовить макет" })).toBeVisible();
  });

  test("mobile: пустое состояние и успешный результат без горизонтального переполнения", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoHome(page);
    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "mobile-empty.png"), fullPage: true });

    await expectNoOverflow(page, "mobile empty");

    // На мобильном онбординг в одну колонку.
    const onboardingList = page.locator('section[aria-labelledby="onboarding-heading"] ol');
    const columns = await onboardingList.evaluate(
      (el) => getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length,
    );
    expect(columns).toBe(1);

    await page.getByRole("button", { name: "Загрузить пример" }).click();
    await expect(page.getByLabel("Текст расшифровки встречи")).toHaveValue(
      new RegExp(EXAMPLE_FRAGMENT.slice(0, 30)),
    );
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(page.getByText("Команда готовит демо личного кабинета")).toBeVisible();
    await expect(page.getByText("4 задачи", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Сверстать главную страницу" })).toBeVisible();

    await expectNoOverflow(page, "mobile success");
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "mobile-success.png"),
      fullPage: true,
    });
  });

  test("экспорт: меню, клавиатура, ARIA, копирование, 4 скачивания и проверка реальных файлов, stale", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 1440, height: 1000 });
    const analyzeCalls = trackAnalyzeRequests(page);
    await gotoHome(page);
    await runControlAnalysis(page);

    // Копирование (прежнее меню рядом с экспортом).
    await page.getByRole("button", { name: "Копировать", exact: true }).click();
    await page.getByRole("button", { name: "Резюме", exact: true }).click();
    await expect(page.getByText("Содержимое “Резюме” скопировано")).toBeVisible();
    await expect
      .poll(() => readClipboard(page))
      .toBe("Команда договорилась выпустить первую версию в пятницу.");

    // «Всё» — единый протокол с ручными уточнениями (пока их нет).
    await page.getByRole("button", { name: "Всё", exact: true }).click();
    await expect.poll(() => readClipboard(page)).toContain("# MeetingBrief — итоги встречи");
    const copiedAll = await readClipboard(page);
    expect(copiedAll).toContain("## Задачи (2)");
    expect(copiedAll).toContain("1. **Подготовить макет**");
    expect(copiedAll).toContain("   - Ответственный: Аня");
    expect(copiedAll).toContain("Фрагмент встречи: «Аня подготовит макет»");
    expect(copiedAll).toMatch(/Дата формирования отчёта: \d{1,2} [а-я]+ \d{4} г\./);

    // Меню экспорта: ARIA и пункты в нужном порядке.
    const trigger = exportTrigger(page);
    await expect(trigger).toHaveAccessibleName(/Экспорт/);
    await expect(trigger).toHaveAttribute("aria-haspopup", "menu");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    const menu = page.getByRole("menu", { name: "Экспорт протокола" });
    await expect(menu).toBeVisible();
    const items = menu.getByRole("menuitem");
    await expect(items).toHaveCount(4);
    await expect(items.nth(0)).toHaveAccessibleName("Word .docx · Редактируемый протокол");
    await expect(items.nth(1)).toHaveAccessibleName("PDF .pdf · Готовый отчёт");
    await expect(items.nth(2)).toHaveAccessibleName("Excel .xlsx · Реестр поручений");
    await expect(items.nth(3)).toHaveAccessibleName("Markdown .md · Текст с разметкой");

    const menuBox = await menu.boundingBox();
    expect(menuBox).not.toBeNull();
    expect(menuBox!.width).toBeGreaterThanOrEqual(260);
    expect(menuBox!.width).toBeLessThanOrEqual(280);
    expect(menuBox!.x).toBeGreaterThanOrEqual(0);
    expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(1440);

    // Фокус на первом пункте и навигация с клавиатуры.
    await expect(items.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(items.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(items.nth(3)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(items.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(items.nth(3)).toBeFocused();

    await page.screenshot({ path: path.join(SCREENSHOTS_DIR, "final-export-menu.png") });

    // Escape закрывает меню и возвращает фокус на кнопку.
    await page.keyboard.press("Escape");
    await expect(menu).toBeHidden();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    await expect(trigger).toBeFocused();

    // Клик вне меню закрывает его.
    await trigger.click();
    await expect(menu).toBeVisible();
    await page.getByRole("heading", { level: 1 }).click();
    await expect(menu).toBeHidden();

    // Tab закрывает меню и возвращает фокус на триггер.
    await trigger.click();
    await expect(items.nth(0)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(menu).toBeHidden();
    await expect(trigger).toBeFocused();

    // Скачиваем все четыре формата и проверяем реальные файлы.
    mkdirSync(EXPORTS_DIR, { recursive: true });
    const files: Partial<Record<"docx" | "pdf" | "xlsx" | "md", string>> = {};

    // 1. Word
    const docxDownload = await downloadFromMenu(page, /Word/);
    expect(docxDownload.suggestedFilename()).toBe(expectedFilename("docx"));
    const docxPath = path.join(EXPORTS_DIR, docxDownload.suggestedFilename());
    await docxDownload.saveAs(docxPath);
    files.docx = docxPath;
    await expect(page.getByText(`Файл ${expectedFilename("docx")} скачан.`)).toBeVisible();
    await expect(trigger).toHaveAccessibleName(/^Экспорт$/);

    // 2. PDF
    const pdfDownload = await downloadFromMenu(page, /PDF/);
    expect(pdfDownload.suggestedFilename()).toBe(expectedFilename("pdf"));
    const pdfPath = path.join(EXPORTS_DIR, pdfDownload.suggestedFilename());
    await pdfDownload.saveAs(pdfPath);
    files.pdf = pdfPath;
    await expect(page.getByText(`Файл ${expectedFilename("pdf")} скачан.`)).toBeVisible();
    await expect(trigger).toHaveAccessibleName(/^Экспорт$/);

    // 3. Excel
    const xlsxDownload = await downloadFromMenu(page, /Excel/);
    expect(xlsxDownload.suggestedFilename()).toBe(expectedFilename("xlsx"));
    const xlsxPath = path.join(EXPORTS_DIR, xlsxDownload.suggestedFilename());
    await xlsxDownload.saveAs(xlsxPath);
    files.xlsx = xlsxPath;
    await expect(page.getByText(`Файл ${expectedFilename("xlsx")} скачан.`)).toBeVisible();
    await expect(trigger).toHaveAccessibleName(/^Экспорт$/);

    // 4. Markdown
    const mdDownload = await downloadFromMenu(page, /Markdown/);
    expect(mdDownload.suggestedFilename()).toBe(expectedFilename("md"));
    const mdPath = path.join(EXPORTS_DIR, mdDownload.suggestedFilename());
    await mdDownload.saveAs(mdPath);
    files.md = mdPath;
    await expect(page.getByText(`Файл ${expectedFilename("md")} скачан.`)).toBeVisible();
    await expect(trigger).toHaveAccessibleName(/^Экспорт$/);

    // --- Проверка DOCX (zip + XML) ---
    const docxFiles = unzipSync(new Uint8Array(readFileSync(docxPath)));
    expect(Object.keys(docxFiles)).toContain("[Content_Types].xml");
    expect(Object.keys(docxFiles)).toContain("word/document.xml");
    const docxXml = strFromU8(docxFiles["word/document.xml"]!);
    expect(docxXml).toContain("MEETINGBRIEF AI");
    expect(docxXml).toContain("Протокол встречи");
    expect(docxXml).toContain("1. Краткое содержание");
    expect(docxXml).toContain("2. Принятые решения");
    expect(docxXml).toContain("3. Задачи и поручения");
    expect(docxXml).toContain("4. Подтверждающие цитаты");
    expect(docxXml).toContain("Подготовить макет");
    expect(docxXml).toContain("Проверить форму");
    expect(docxXml).toContain("Аня");
    expect(docxXml).toContain("Борис");
    expect(docxXml).toContain("<w:tbl>");
    expect(docxXml).toContain("<w:tblHeader/>");
    const footerName = Object.keys(docxFiles).find((name) => /^word\/footer\d*\.xml$/.test(name));
    expect(footerName).toBeTruthy();
    expect(strFromU8(docxFiles[footerName!]!)).toContain("Страница ");
    expect(strFromU8(docxFiles["word/styles.xml"]!)).toContain("Calibri");
    // Кириллица не превратилась в escape-последовательности или «кракозябры».
    expect(docxXml).not.toContain("�");

    // --- Проверка PDF (сигнатура, страницы, извлекаемый текст с кириллицей) ---
    const pdfBytes = new Uint8Array(readFileSync(pdfPath));
    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe("%PDF-");
    const { pageCount, pages } = await extractPdfPages(pdfBytes);
    expect(pageCount).toBeGreaterThanOrEqual(1);
    const pdfText = pages.join("\n");
    expect(pdfText).toContain("MEETINGBRIEF AI");
    expect(pdfText).toContain("Протокол встречи");
    expect(pdfText).toContain("1. Краткое содержание");
    expect(pdfText).toContain("2. Принятые решения");
    expect(pdfText).toContain("3. Задачи и поручения");
    expect(pdfText).toContain("4. Подтверждающие цитаты");
    expect(pdfText).toContain("Подготовить макет");
    expect(pdfText).toContain("Проверить форму");
    expect(pdfText).toContain("Аня");
    expect(pdfText).toContain("Борис");
    expect(pdfText).toContain(`Страница 1 из ${pageCount}`);
    expect(pdfText).not.toContain("�");

    // --- Проверка XLSX (листы, заголовки, значения, стили) ---
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(xlsxPath);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Задачи",
      "Решения",
      "Итоги встречи",
    ]);
    const tasksSheet = workbook.getWorksheet("Задачи")!;
    expect([1, 2, 3, 4, 5, 6].map((column) => tasksSheet.getRow(1).getCell(column).value)).toEqual([
      "№",
      "Задача",
      "Ответственный",
      "Срок",
      "Подтверждающая цитата",
      "Ручное уточнение",
    ]);
    expect([1, 2, 3, 4, 5, 6].map((column) => tasksSheet.getRow(2).getCell(column).value)).toEqual([
      1,
      "Подготовить макет",
      "Аня",
      "не указан",
      "Аня подготовит макет",
      "—",
    ]);
    expect(tasksSheet.getRow(3).getCell(3).value).toBe("Борис");
    expect(tasksSheet.getRow(3).getCell(4).value).toBe("не указан");
    expect([1, 2, 3, 4, 5, 6].map((column) => tasksSheet.getColumn(column).width)).toEqual([
      6, 55, 25, 22, 65, 25,
    ]);
    expect(tasksSheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(tasksSheet.autoFilter).toBe("A1:F3");
    expect(tasksSheet.getRow(2).getCell(2).alignment).toMatchObject({
      vertical: "top",
      wrapText: true,
    });
    const summarySheet = workbook.getWorksheet("Итоги встречи")!;
    expect(summarySheet.getRow(3).getCell(2).value).toBe(
      "Команда договорилась выпустить первую версию в пятницу.",
    );

    // --- Проверка Markdown ---
    const markdown = readFileSync(mdPath, "utf8");
    expect(markdown.startsWith("# MeetingBrief — итоги встречи")).toBe(true);
    expect(markdown).toContain("## Краткое резюме");
    expect(markdown).toContain("## Задачи (2)");
    expect(markdown).toContain("1. **Подготовить макет**");
    expect(markdown).toContain("   - Ответственный: Аня");
    expect(markdown).toContain("   - Срок: не указан");
    expect(markdown).toContain("   - Фрагмент встречи: «Аня подготовит макет»");

    // Никаких дополнительных AI-запросов из-за копирования/экспорта.
    expect(analyzeCalls).toHaveLength(1);

    // Редактирование после результата делает его устаревшим: экспорт заблокирован.
    await page.getByLabel("Текст расшифровки встречи").fill(CONTROL + "\nДобавили новый пункт.");
    await expect(page.getByText("Текст расшифровки изменился после запуска")).toBeVisible();
    await expect(
      page.getByText(
        "Копирование и экспорт недоступны, пока протокол не соответствует текущему тексту.",
      ),
    ).toBeVisible();
    await expect(trigger).toBeDisabled();
    await expect(page.getByRole("button", { name: "Копировать", exact: true })).toBeDisabled();
  });

  test("редактирование: inline-правка ответственного и срока, отмена, сброс, экспорт и сброс при новом анализе", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 1280, height: 1000 });
    const analyzeCalls = trackAnalyzeRequests(page);
    await gotoHome(page);
    await runControlAnalysis(page);

    const firstCard = taskCard(page, "Подготовить макет");
    await expect(firstCard).toBeVisible();

    // 1. Срок: открыть редактор, ввести текстом «До пятницы», сохранить по Enter.
    await firstCard.getByRole("button", { name: "Изменить срок" }).click();
    const deadlineInput = firstCard.getByLabel("Срок", { exact: true });
    await expect(deadlineInput).toBeFocused();
    await expect(deadlineInput).toHaveValue("");
    await deadlineInput.fill("  До   пятницы ");
    await deadlineInput.press("Enter");

    await expect(firstCard.getByText("До пятницы", { exact: true })).toBeVisible();
    await expect(firstCard.getByText("Уточнено вручную", { exact: true })).toBeVisible();
    await expect(firstCard.getByRole("button", { name: "Изменить срок" })).toBeFocused();
    // Протокол не устарел от ручной правки: меняется только override, не текст.
    await expect(page.getByText("Текст расшифровки изменился после запуска")).toHaveCount(0);
    await expect(exportTrigger(page)).toBeEnabled();

    // 2. Отмена по Escape: значение не меняется.
    await firstCard.getByRole("button", { name: "Изменить ответственного" }).click();
    const assigneeInput = firstCard.getByLabel("Ответственный", { exact: true });
    await expect(assigneeInput).toHaveValue("Аня");
    await assigneeInput.fill("Оля");
    await assigneeInput.press("Escape");
    await expect(firstCard.getByText("Аня", { exact: true })).toBeVisible();
    await expect(firstCard.getByText("Оля", { exact: true })).toHaveCount(0);
    await expect(firstCard.getByRole("button", { name: "Изменить ответственного" })).toBeFocused();

    // 3. Редактирование ответственного в первой карточке.
    await firstCard.getByRole("button", { name: "Изменить ответственного" }).click();
    const assigneeInput2 = firstCard.getByLabel("Ответственный", { exact: true });
    await assigneeInput2.fill("Ольга Петрова");
    await firstCard.getByRole("button", { name: "Сохранить ответственного" }).click();
    await expect(firstCard.getByText("Ольга Петрова", { exact: true })).toBeVisible();
    await expect(firstCard.getByRole("button", { name: "Изменить ответственного" })).toBeFocused();
    await expect(firstCard.getByText("Уточнено вручную", { exact: true })).toHaveCount(2);

    // 5. Вторая карточка: правка пустого срока и возврат исходного значения.
    const secondCard = taskCard(page, "Проверить форму");
    await secondCard.getByRole("button", { name: "Изменить срок" }).click();
    const secondDeadline = secondCard.getByLabel("Срок", { exact: true });
    await expect(secondDeadline).toHaveValue("");
    await secondDeadline.fill("После согласования");
    // Скриншот inline-редактора срока.
    await secondCard.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "final-edit-inline.png"),
      fullPage: false,
    });
    await secondDeadline.press("Enter");
    await expect(secondCard.getByText("После согласования", { exact: true })).toBeVisible();
    await expect(secondCard.getByText("Уточнено вручную", { exact: true })).toBeVisible();

    // Пустой ввод: ошибка, значение остаётся прежним после отмены.
    await secondCard.getByRole("button", { name: "Изменить ответственного" }).click();
    const secondAssignee = secondCard.getByLabel("Ответственный", { exact: true });
    await secondAssignee.fill("   ");
    await secondCard.getByRole("button", { name: "Сохранить ответственного" }).click();
    await expect(secondCard.getByRole("alert")).toHaveText(
      "Введите значение или нажмите «Отмена».",
    );
    await secondCard.getByRole("button", { name: "Отменить изменение ответственного" }).click();
    await expect(secondCard.getByText("Борис", { exact: true })).toBeVisible();

    // Скриншот карточки с бейджем «Уточнено вручную» и inline-редактором.
    await firstCard.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "final-edit-task.png"),
      fullPage: false,
    });

    // 6. «Вернуть исходное» для срока во второй карточке.
    await secondCard.getByRole("button", { name: "Вернуть исходный срок" }).click();
    await expect(secondCard.getByText("Не указан", { exact: true })).toBeVisible();
    await expect(secondCard.getByText("После согласования", { exact: true })).toHaveCount(0);
    await expect(secondCard.getByText("Уточнено вручную", { exact: true })).toHaveCount(0);
    await expect(secondCard.getByRole("button", { name: "Изменить срок" })).toBeFocused();

    // 7. Экспорт и копирование учитывают ручные уточнения, evidence не меняется.
    mkdirSync(EXPORTS_DIR, { recursive: true });

    const mdDownload = await downloadFromMenu(page, /Markdown/);
    const mdPath = path.join(EXPORTS_DIR, "edited-" + mdDownload.suggestedFilename());
    await mdDownload.saveAs(mdPath);
    const markdown = readFileSync(mdPath, "utf8");
    expect(markdown).toContain("1. **Подготовить макет**");
    expect(markdown).toContain("   - Ответственный: Ольга Петрова (уточнено вручную)");
    expect(markdown).toContain("   - Срок: До пятницы (уточнено вручную)");
    expect(markdown).toContain("   - Фрагмент встречи: «Аня подготовит макет»");
    expect(markdown).toContain(
      "2. **Проверить форму**\n   - Ответственный: Борис\n   - Срок: не указан",
    );
    await expect(page.getByText(`Файл ${expectedFilename("md")} скачан.`)).toBeVisible();
    await expect(exportTrigger(page)).toHaveAccessibleName(/^Экспорт$/);

    const xlsxDownload = await downloadFromMenu(page, /Excel/);
    const xlsxPath = path.join(EXPORTS_DIR, "edited-" + xlsxDownload.suggestedFilename());
    await xlsxDownload.saveAs(xlsxPath);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(xlsxPath);
    const sheet = workbook.getWorksheet("Задачи")!;
    expect(sheet.getRow(2).getCell(3).value).toBe("Ольга Петрова");
    expect(sheet.getRow(2).getCell(4).value).toBe("До пятницы");
    expect(sheet.getRow(2).getCell(5).value).toBe("Аня подготовит макет");
    expect(sheet.getRow(2).getCell(6).value).toBe(
      "Ответственный (уточнено вручную); Срок (уточнено вручную)",
    );
    expect(sheet.getRow(3).getCell(3).value).toBe("Борис");
    expect(sheet.getRow(3).getCell(4).value).toBe("не указан");
    expect(sheet.getRow(3).getCell(6).value).toBe("—");
    await expect(page.getByText(`Файл ${expectedFilename("xlsx")} скачан.`)).toBeVisible();
    await expect(exportTrigger(page)).toHaveAccessibleName(/^Экспорт$/);

    const docxDownload = await downloadFromMenu(page, /Word/);
    const docxPath = path.join(EXPORTS_DIR, "edited-" + docxDownload.suggestedFilename());
    await docxDownload.saveAs(docxPath);
    const docxXml = strFromU8(
      unzipSync(new Uint8Array(readFileSync(docxPath)))["word/document.xml"]!,
    );
    expect(docxXml).toContain("Ольга Петрова");
    expect(docxXml).toContain("До пятницы");
    expect(docxXml).toContain("(уточнено вручную)");
    expect(docxXml).toContain("Борис");
    expect(docxXml).toContain("Аня подготовит макет");
    await expect(page.getByText(`Файл ${expectedFilename("docx")} скачан.`)).toBeVisible();
    await expect(exportTrigger(page)).toHaveAccessibleName(/^Экспорт$/);

    // В PDF ручные уточнения тоже попадают, кириллица извлекается.
    const pdfDownload = await downloadFromMenu(page, /PDF/);
    const pdfPath = path.join(EXPORTS_DIR, "edited-" + pdfDownload.suggestedFilename());
    await pdfDownload.saveAs(pdfPath);
    const pdfText = (await extractPdfPages(new Uint8Array(readFileSync(pdfPath)))).pages.join(" ");
    expect(pdfText).toContain("Ольга Петрова");
    expect(pdfText).toContain("До пятницы");
    expect(pdfText).toContain("уточнено вручную");
    await expect(page.getByText(`Файл ${expectedFilename("pdf")} скачан.`)).toBeVisible();
    await expect(exportTrigger(page)).toHaveAccessibleName(/^Экспорт$/);

    // Копирование «Задачи» тоже берёт актуальный протокол с ручными уточнениями.
    await page.getByRole("button", { name: "Копировать", exact: true }).click();
    await page.getByRole("button", { name: "Задачи", exact: true }).click();
    await expect
      .poll(() => readClipboard(page))
      .toContain("   - Ответственный: Ольга Петрова (уточнено вручную)");
    const copiedTasks = await readClipboard(page);
    expect(copiedTasks).toContain("   - Срок: До пятницы (уточнено вручную)");
    expect(copiedTasks).toContain(
      "2. **Проверить форму**\n   - Ответственный: Борис\n   - Срок: не указан",
    );
    expect(copiedTasks).toContain("Фрагмент встречи: «Аня подготовит макет»");
    // Меню копирования не мешает дальнейшей работе (фокус вне группы — скрывается).
    await page.getByRole("heading", { level: 1 }).click();

    // 8. Новый анализ (тот же текст) сбрасывает ручные уточнения.
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(resultPanel(page).getByText("Уточнено вручную")).toHaveCount(0);
    await expect(page.getByText("Ольга Петрова", { exact: true })).toHaveCount(0);
    const firstCardAfter = taskCard(page, "Подготовить макет");
    await expect(firstCardAfter.getByText("Аня", { exact: true })).toBeVisible();
    await expect(firstCardAfter.getByText("Не указан", { exact: true })).toBeVisible();
    await expect(firstCardAfter.getByText("Ольга Петрова", { exact: true })).toHaveCount(0);

    // Правки и экспорт не породили дополнительных AI-запросов: только 2 запуска анализа.
    expect(analyzeCalls).toHaveLength(2);
  });

  test("проверка источника: одно совпадение, несколько совпадений, отсутствие и закрытие", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const analyzeCalls = trackAnalyzeRequests(page);

    // --- Одно совпадение ---
    await gotoHome(page);
    await runControlAnalysis(page);
    const firstCard = taskCard(page, "Подготовить макет");
    await firstCard.getByRole("button", { name: "Фрагмент встречи" }).click();
    await expect(firstCard.getByText("«Аня подготовит макет»")).toBeVisible();

    const sourceButton = firstCard.getByRole("button", { name: "Показать источник" });
    await sourceButton.click();

    const sourceRegion = page.getByRole("region", { name: "Проверка источника цитаты" });
    await expect(sourceRegion).toBeVisible();
    await expect(sourceRegion.getByText("Найдено одно совпадение в тексте")).toBeVisible();
    await expect(sourceRegion.locator("mark")).toHaveText("Аня подготовит макет");
    await expect(sourceRegion.getByText("Фрагмент выделен в поле выше")).toBeVisible();
    // Кнопка в карточке показывает, что источник открыт.
    await expect(sourceButton).toHaveAttribute("aria-pressed", "true");

    const textarea = page.getByLabel("Текст расшифровки встречи");
    await expect
      .poll(() =>
        textarea.evaluate((el: HTMLTextAreaElement) =>
          el.value.slice(el.selectionStart, el.selectionEnd),
        ),
      )
      .toBe("Аня подготовит макет");
    await expect.poll(() => textarea.evaluate((el) => document.activeElement === el)).toBe(true);

    // Прокручиваем страницу так, чтобы блок проверки и поле были видны на скриншоте.
    await sourceRegion.scrollIntoViewIfNeeded();
    await page.waitForTimeout(150);
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "final-evidence-source.png"),
      fullPage: false,
    });

    // Закрытие блока проверки.
    await page.getByRole("button", { name: "Закрыть проверку источника" }).click();
    await expect(sourceRegion).toHaveCount(0);
    await expect(sourceButton).toHaveAttribute("aria-pressed", "false");

    // --- Цитата не найдена: текст изменили после анализа ---
    await page
      .getByLabel("Текст расшифровки встречи")
      .fill(CONTROL.replace("Аня подготовит макет", "Аня подготовит презентацию"));
    await expect(page.getByText("Текст расшифровки изменился после запуска")).toBeVisible();
    await sourceButton.click();
    await expect(sourceRegion.getByText("Фрагмент не найден в текущем тексте")).toBeVisible();
    await expect(sourceRegion.locator("mark")).toHaveCount(0);
    await page.getByRole("button", { name: "Закрыть проверку источника" }).click();
    await expect(sourceRegion).toHaveCount(0);

    // --- Несколько совпадений: произвольный выбор не делается ---
    const duplicateTranscript = `${CONTROL}\nНапоминаю: Аня подготовит макет.`;
    await page.getByLabel("Текст расшифровки встречи").fill(duplicateTranscript);
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(page.getByRole("heading", { name: "Проверить форму" })).toBeVisible();
    await expect(page.getByText("Текст расшифровки изменился после запуска")).toHaveCount(0);

    const card = taskCard(page, "Подготовить макет");
    await card.getByRole("button", { name: "Фрагмент встречи" }).click();
    await card.getByRole("button", { name: "Показать источник" }).click();

    const region = page.getByRole("region", { name: "Проверка источника цитаты" });
    await expect(
      region.getByText("Найдено совпадений: 2 — совпадение не выбрано автоматически"),
    ).toBeVisible();
    await expect(region.locator("mark")).toHaveCount(2);
    await expect(region.getByText("Совпадение 1", { exact: true })).toBeVisible();
    await expect(region.getByText("Совпадение 2", { exact: true })).toBeVisible();

    // Ни одно совпадение не выделено автоматически.
    const autoSelection = await page
      .getByLabel("Текст расшифровки встречи")
      .evaluate((el: HTMLTextAreaElement) => ({
        start: el.selectionStart,
        end: el.selectionEnd,
        focused: document.activeElement === el,
      }));
    expect(autoSelection.focused).toBe(false);
    expect(autoSelection.start).toBe(autoSelection.end);

    // Пользователь сам открывает нужное совпадение.
    const firstIndex = duplicateTranscript.indexOf("Аня подготовит макет");
    const secondIndex = duplicateTranscript.lastIndexOf("Аня подготовит макет");
    expect(firstIndex).toBeGreaterThanOrEqual(0);
    expect(secondIndex).toBeGreaterThan(firstIndex);

    await region.getByRole("button", { name: "Показать в тексте" }).nth(1).click();
    await expect
      .poll(() =>
        page.getByLabel("Текст расшифровки встречи").evaluate((el: HTMLTextAreaElement) => ({
          start: el.selectionStart,
          end: el.selectionEnd,
        })),
      )
      .toEqual({ start: secondIndex, end: secondIndex + "Аня подготовит макет".length });

    await region.getByRole("button", { name: "Показать в тексте" }).nth(0).click();
    await expect
      .poll(() =>
        page.getByLabel("Текст расшифровки встречи").evaluate((el: HTMLTextAreaElement) => ({
          start: el.selectionStart,
          end: el.selectionEnd,
        })),
      )
      .toEqual({ start: firstIndex, end: firstIndex + "Аня подготовит макет".length });

    // Смена результата (новый анализ) закрывает блок источника.
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(page.getByRole("heading", { name: "Подготовить макет" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Проверка источника цитаты" })).toHaveCount(0);

    // Проверка источника не вызывает AI-запросов: только 3 запуска анализа.
    expect(analyzeCalls).toHaveLength(3);
  });

  test("FAQ и онбординг: аккордеон, клавиатура, доступность и отсутствие AI-запросов", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const analyzeCalls = trackAnalyzeRequests(page);
    await gotoHome(page);

    const faq = page.locator('section[aria-labelledby="faq-heading"]');
    await faq.scrollIntoViewIfNeeded();
    await expect(faq.getByRole("heading", { name: "Часто задаваемые вопросы" })).toBeVisible();

    const triggers = faq.locator("[data-faq-trigger]");
    await expect(triggers).toHaveCount(8);

    // Все вопросы закрыты по умолчанию.
    for (let index = 0; index < 8; index += 1) {
      await expect(triggers.nth(index)).toHaveAttribute("aria-expanded", "false");
      await expect(triggers.nth(index)).toHaveAttribute("aria-controls", /^faq-panel-/);
    }
    const panels = faq.locator('[role="region"]');
    await expect(panels).toHaveCount(8);
    for (let index = 0; index < 8; index += 1) {
      await expect(panels.nth(index)).toHaveAttribute("aria-hidden", "true");
      await expect(panels.nth(index)).toHaveAttribute("inert", "");
    }

    // Можно открыть несколько вопросов одновременно.
    await triggers.nth(0).click();
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "true");
    await expect(panels.nth(0)).toHaveAttribute("aria-hidden", "false");
    await expect(panels.nth(0)).not.toHaveAttribute("inert", "");
    await expect(panels.nth(0)).toContainText("русский язык");
    await expect(panels.nth(0)).toContainText("смешанные");

    await triggers.nth(1).click();
    await expect(triggers.nth(1)).toHaveAttribute("aria-expanded", "true");
    await expect(panels.nth(1)).toContainText("12 000 символов");
    await expect(panels.nth(1)).toContainText("MAX_TRANSCRIPT_LENGTH");
    // Первый открытый вопрос остался открытым.
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "true");

    await triggers.nth(2).click();
    await expect(panels.nth(2)).toContainText("аудио, видео и файлов нет");
    await triggers.nth(3).click();
    await expect(panels.nth(3)).toContainText("решения отдельным списком не извлекаются");
    await triggers.nth(4).click();
    await expect(panels.nth(4)).toContainText("Уточнено вручную");
    await triggers.nth(5).click();
    await expect(panels.nth(5)).toContainText("внешнему AI-провайдеру");
    await expect(panels.nth(5)).toContainText("Upstash");
    await expect(panels.nth(5)).toContainText("localStorage");
    await triggers.nth(6).click();
    await expect(panels.nth(6)).toContainText("Word (.docx)");
    await expect(panels.nth(6)).toContainText("Excel (.xlsx)");
    await triggers.nth(7).click();
    await expect(panels.nth(7)).toContainText("остаётся в поле ввода");
    await expect(panels.nth(7)).toContainText("/demo");
    await expect(panels.nth(7)).toContainText("не гарантируется");

    // Закрытие первого вопроса не закрывает остальные.
    await triggers.nth(0).click();
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "false");
    await expect(triggers.nth(1)).toHaveAttribute("aria-expanded", "true");

    // Клавиатурная навигация по заголовкам вопросов.
    await triggers.nth(0).focus();
    await page.keyboard.press("ArrowDown");
    await expect(triggers.nth(1)).toBeFocused();
    await page.keyboard.press("End");
    await expect(triggers.nth(7)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(triggers.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await expect(triggers.nth(7)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(triggers.nth(7)).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Space");
    await expect(triggers.nth(7)).toHaveAttribute("aria-expanded", "true");

    // Геометрия FAQ на desktop: одна колонка 800–880px, отступ сверху 48–64px.
    const faqMetrics = await faq.evaluate((el) => {
      const style = getComputedStyle(el);
      const trigger = el.querySelector<HTMLButtonElement>("[data-faq-trigger]");
      const answer = el.querySelector<HTMLParagraphElement>('[role="region"] p');
      const heading = el.querySelector<HTMLHeadingElement>("#faq-heading");
      return {
        width: el.getBoundingClientRect().width,
        marginTop: Number.parseFloat(style.marginTop),
        triggerMinHeight: trigger ? trigger.getBoundingClientRect().height : 0,
        triggerPaddingTop: trigger ? Number.parseFloat(getComputedStyle(trigger).paddingTop) : 0,
        answerFontSize: answer ? Number.parseFloat(getComputedStyle(answer).fontSize) : 0,
        answerLineHeight: answer ? Number.parseFloat(getComputedStyle(answer).lineHeight) : 0,
        headingFontSize: heading ? Number.parseFloat(getComputedStyle(heading).fontSize) : 0,
      };
    });
    expect(faqMetrics.width).toBeGreaterThanOrEqual(800);
    expect(faqMetrics.width).toBeLessThanOrEqual(880);
    expect(faqMetrics.marginTop).toBeGreaterThanOrEqual(48);
    expect(faqMetrics.marginTop).toBeLessThanOrEqual(64);
    expect(faqMetrics.triggerMinHeight).toBeGreaterThanOrEqual(44);
    expect(faqMetrics.triggerPaddingTop).toBeGreaterThanOrEqual(16);
    expect(faqMetrics.triggerPaddingTop).toBeLessThanOrEqual(18);
    expect(faqMetrics.answerFontSize).toBeCloseTo(14, 1);
    expect(faqMetrics.answerLineHeight / faqMetrics.answerFontSize).toBeGreaterThanOrEqual(1.65);
    expect(faqMetrics.answerLineHeight / faqMetrics.answerFontSize).toBeLessThanOrEqual(1.75);
    expect(faqMetrics.headingFontSize).toBeGreaterThanOrEqual(26);
    expect(faqMetrics.headingFontSize).toBeLessThanOrEqual(28);

    // Для скриншота прокручиваем так, чтобы был виден заголовок FAQ.
    await faq.evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.waitForTimeout(200);
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "final-faq-desktop.png"),
      fullPage: false,
    });

    // FAQ, онбординг и ссылки не запускают анализ.
    expect(analyzeCalls).toHaveLength(0);

    // Переход «Попробовать демо» → /demo, там тоже без AI-запросов.
    const demoLink = page
      .locator('section[aria-labelledby="onboarding-heading"]')
      .getByRole("link", {
        name: /Попробовать демо/,
      });
    await demoLink.click();
    await expect(page).toHaveURL(/\/demo$/);
    await expect(
      page.getByRole("region", { name: "Демо-режим: переключение состояний" }),
    ).toBeVisible();
    const demoOnboarding = page.locator('section[aria-labelledby="onboarding-heading"]');
    await expect(demoOnboarding.getByRole("link", { name: /Попробовать демо/ })).toHaveCount(0);
    await expect(demoOnboarding.locator("ol > li")).toHaveCount(3);
    // FAQ есть и на странице демо.
    await expect(page.getByRole("heading", { name: "Часто задаваемые вопросы" })).toBeVisible();
    await expect(page.locator("[data-faq-trigger]")).toHaveCount(8);
    expect(analyzeCalls).toHaveLength(0);
  });

  test("demo: прототип состояний, правки и экспорт работают без AI-запросов и сбрасываются при смене состояния", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    const analyzeCalls = trackAnalyzeRequests(page);
    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: "Расшифровка встречи" })).toBeVisible();

    await page.locator('[data-demo="success"]').click();
    await expect(page.getByText("4 задачи", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Подготовить финальный макет главной страницы" }),
    ).toBeVisible();

    // Ручная правка в демо.
    const firstCard = taskCard(page, "Подготовить финальный макет главной страницы");
    await firstCard.getByRole("button", { name: "Изменить срок" }).click();
    await firstCard.getByLabel("Срок", { exact: true }).fill("До пятницы");
    await firstCard.getByLabel("Срок", { exact: true }).press("Enter");
    await expect(firstCard.getByText("До пятницы", { exact: true })).toBeVisible();
    await expect(firstCard.getByText("Уточнено вручную", { exact: true })).toBeVisible();

    // Проверка источника в демо (несколько совпадений цитаты задачи 4).
    const fourthCard = taskCard(page, "Подключить тестовый платёжный модуль");
    await fourthCard.getByRole("button", { name: "Фрагмент встречи" }).click();
    await fourthCard.getByRole("button", { name: "Показать источник" }).click();
    await expect(page.getByRole("region", { name: "Проверка источника цитаты" })).toBeVisible();
    await page.getByRole("button", { name: "Закрыть проверку источника" }).click();

    // Экспорт в демо: Markdown с ручным уточнением.
    mkdirSync(EXPORTS_DIR, { recursive: true });
    const mdDownload = await downloadFromMenu(page, /Markdown/);
    expect(mdDownload.suggestedFilename()).toBe(expectedFilename("md"));
    const mdPath = path.join(EXPORTS_DIR, "demo-" + mdDownload.suggestedFilename());
    await mdDownload.saveAs(mdPath);
    const markdown = readFileSync(mdPath, "utf8");
    expect(markdown).toContain("## Задачи (4)");
    expect(markdown).toContain("До пятницы (уточнено вручную)");
    expect(markdown).toContain("«Мария: Да, подготовлю финальный макет до вторника.»");
    await expect(page.getByText(`Файл ${expectedFilename("md")} скачан.`)).toBeVisible();
    await expect(exportTrigger(page)).toHaveAccessibleName(/^Экспорт$/);

    // Переключение состояния сбрасывает ручные уточнения (не переносятся в другой результат).
    await page.locator('[data-demo="noTasks"]').click();
    await expect(page.getByText("Задач не найдено")).toBeVisible();
    await page.locator('[data-demo="success"]').click();
    await expect(page.getByText("4 задачи", { exact: true })).toBeVisible();
    await expect(resultPanel(page).getByText("Уточнено вручную")).toHaveCount(0);
    await expect(
      taskCard(page, "Подготовить финальный макет главной страницы").getByText("до вторника", {
        exact: true,
      }),
    ).toBeVisible();

    // Состояние «Загрузка» по кнопке «Составить протокол» → «Готово» без сети.
    await page.locator('[data-demo="draft"]').click();
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(page.getByText("Анализируем встречу", { exact: true })).toBeVisible();
    await expect(page.getByText("4 задачи", { exact: true })).toBeVisible({ timeout: 5000 });

    // Состояние «Устарело»: экспорт заблокирован.
    await page.locator('[data-demo="stale"]').click();
    await expect(page.getByText("Текст расшифровки изменился после запуска")).toBeVisible();
    await expect(exportTrigger(page)).toBeDisabled();

    expect(analyzeCalls).toHaveLength(0);
  });

  test("адаптивность: 1920/1440/1366/1280/1024/768/390/320 без переполнения, меню экспорта в пределах viewport", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: "Расшифровка встречи" })).toBeVisible();

    const viewports = [
      { width: 1920, height: 1080 },
      { width: 1440, height: 900 },
      { width: 1366, height: 768 },
      { width: 1280, height: 800 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ];

    const onboardingList = page.locator('section[aria-labelledby="onboarding-heading"] ol');
    const faq = page.locator('section[aria-labelledby="faq-heading"]');
    const menu = page.getByRole("menu", { name: "Экспорт протокола" });

    for (const viewport of viewports) {
      const label = `${viewport.width}x${viewport.height}`;
      await page.setViewportSize(viewport);

      // Пустое состояние.
      await expectNoOverflow(page, `${label} empty`);

      // Онбординг: 3 колонки на desktop/tablet, 1 на mobile.
      const columns = await onboardingList.evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(" ").filter(Boolean).length,
      );
      expect(columns, `${label} onboarding columns`).toBe(viewport.width >= 768 ? 3 : 1);

      // FAQ помещается по ширине и не уже 280px.
      await faq.scrollIntoViewIfNeeded();
      const faqWidth = await faq.evaluate((el) => el.getBoundingClientRect().width);
      expect(faqWidth, `${label} FAQ width`).toBeLessThanOrEqual(viewport.width);
      expect(faqWidth, `${label} FAQ width`).toBeGreaterThanOrEqual(
        Math.min(280, viewport.width - 40),
      );

      // Успешный результат в демо: полный интерфейс без переполнения.
      await page.locator('[data-demo="success"]').click();
      await expect(page.getByText("4 задачи", { exact: true })).toBeVisible();
      await page.evaluate(() => window.scrollTo(0, 0));
      await expectNoOverflow(page, `${label} success`);

      // Правка и меню экспорта на узких экранах.
      if ([1024, 768, 390, 320].includes(viewport.width)) {
        const card = taskCard(page, "Подготовить финальный макет главной страницы");
        await card.getByRole("button", { name: "Изменить срок" }).click();
        await expect(card.getByLabel("Срок", { exact: true })).toBeVisible();
        await expectNoOverflow(page, `${label} inline edit`);
        await expect(
          card.getByLabel("Срок", { exact: true }),
          `${label}: поле в фокусе`,
        ).toBeFocused();
        await card.getByLabel("Срок", { exact: true }).press("Escape");

        await exportTrigger(page).scrollIntoViewIfNeeded();
        await exportTrigger(page).click();
        await expect(menu).toBeVisible();
        const box = await menu.boundingBox();
        expect(box, `${label} menu box`).not.toBeNull();
        expect(box!.x, `${label} menu left`).toBeGreaterThanOrEqual(0);
        expect(box!.y, `${label} menu top`).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width, `${label} menu right`).toBeLessThanOrEqual(
          viewport.width + 0.5,
        );
        expect(box!.y + box!.height, `${label} menu bottom`).toBeLessThanOrEqual(
          viewport.height + 0.5,
        );
        // Меню не перекрывает триггер по горизонтали за пределами экрана и закрывается по Escape.
        await page.keyboard.press("Escape");
        await expect(menu).toBeHidden();
      }
      await page.locator('[data-demo="empty"]').click();
    }
  });

  test("mobile: FAQ — аккордеон, тач-зоны и скриншот", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoHome(page);

    const faq = page.locator('section[aria-labelledby="faq-heading"]');
    await faq.scrollIntoViewIfNeeded();
    await expect(faq.getByRole("heading", { name: "Часто задаваемые вопросы" })).toBeVisible();

    const triggers = faq.locator("[data-faq-trigger]");
    await expect(triggers).toHaveCount(8);
    for (let index = 0; index < 8; index += 1) {
      const box = await triggers.nth(index).boundingBox();
      expect(box, `тач-зона вопроса ${index + 1}`).not.toBeNull();
      expect(box!.height, `высота кнопки вопроса ${index + 1}`).toBeGreaterThanOrEqual(44);
    }

    await triggers.nth(0).click();
    await triggers.nth(1).click();
    await expect(triggers.nth(0)).toHaveAttribute("aria-expanded", "true");
    await expect(triggers.nth(1)).toHaveAttribute("aria-expanded", "true");
    await expect(faq.locator('[role="region"]').nth(1)).toContainText("12 000 символов");

    const padding = await triggers
      .nth(2)
      .evaluate((el) => Number.parseFloat(getComputedStyle(el).paddingTop));
    expect(padding).toBeGreaterThanOrEqual(12);
    expect(padding).toBeLessThanOrEqual(16);

    await expectNoOverflow(page, "mobile FAQ");
    await faq.scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(SCREENSHOTS_DIR, "final-faq-mobile.png"),
      fullPage: false,
    });
  });

  test("пустой список задач показывает корректное пустое состояние", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoHome(page);
    await page.getByLabel("Текст расшифровки встречи").fill("Обсудили планы. [MOCK:NO_TASKS]");
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(page.getByText("Задач не найдено")).toBeVisible();
    await expect(page.getByText("0 задач", { exact: true })).toBeVisible();

    // Экспорт доступен и без задач: Word/Excel/Markdown содержат честные пустые состояния.
    mkdirSync(EXPORTS_DIR, { recursive: true });
    const mdDownload = await downloadFromMenu(page, /Markdown/);
    const mdPath = path.join(EXPORTS_DIR, "no-tasks-" + mdDownload.suggestedFilename());
    await mdDownload.saveAs(mdPath);
    const markdown = readFileSync(mdPath, "utf8");
    expect(markdown).toContain("## Задачи (0)");
    expect(markdown).toContain("Задач не найдено.");
    await expect(page.getByText(`Файл ${expectedFilename("md")} скачан.`)).toBeVisible();
    await expect(exportTrigger(page)).toHaveAccessibleName(/^Экспорт$/);

    const xlsxDownload = await downloadFromMenu(page, /Excel/);
    const xlsxPath = path.join(EXPORTS_DIR, "no-tasks-" + xlsxDownload.suggestedFilename());
    await xlsxDownload.saveAs(xlsxPath);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(xlsxPath);
    expect(workbook.getWorksheet("Задачи")!.getRow(2).getCell(1).value).toBe("Задач не найдено.");
    expect(workbook.getWorksheet("Итоги встречи")!.getRow(5).getCell(2).value).toBe(
      "Задач не найдено.",
    );
  });

  test("responsive audit: mobile panel padding, long content and extra viewports stay within viewport", async ({
    page,
  }) => {
    await page.goto("/demo");
    await expect(page.getByRole("heading", { name: "Расшифровка встречи" })).toBeVisible();

    await page.setViewportSize({ width: 320, height: 640 });
    await expectNoOverflow(page, "320 /demo header");
    const headerLink = page.getByRole("link", { name: "Рабочий режим" });
    await expect(headerLink).toBeVisible();
    const headerBox = await headerLink.boundingBox();
    expect(headerBox).not.toBeNull();
    expect(headerBox!.x).toBeGreaterThanOrEqual(0);
    expect(headerBox!.x + headerBox!.width).toBeLessThanOrEqual(320 + 1);

    const transcriptPadding = await page
      .locator('section[aria-labelledby="transcript-heading"]')
      .evaluate((el) => {
        const s = getComputedStyle(el);
        return { left: parseFloat(s.paddingLeft), right: parseFloat(s.paddingRight), top: parseFloat(s.paddingTop) };
      });
    expect(transcriptPadding.left, "transcript panel left padding").toBeGreaterThanOrEqual(14);
    expect(transcriptPadding.right, "transcript panel right padding").toBeGreaterThanOrEqual(14);
    expect(transcriptPadding.top, "transcript panel top padding").toBeGreaterThanOrEqual(16);

    await page.locator('[data-demo="draft"]').click();
    const longText =
      "ОченьДлинноеСловоБезПробелов".repeat(40) +
      "\n" +
      ("Длинная строка с пробелами. ").repeat(120) +
      "\nhttps://example.com/" +
      "very-long-path-segment/".repeat(20);
    await page.getByLabel("Текст расшифровки встречи").fill(longText);
    await expectNoOverflow(page, "320 long text draft");

    await page.locator('[data-demo="success"]').click();
    await expect(page.getByText("4 задачи", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Фрагмент встречи" }).first().click();
    await page.getByRole("button", { name: "Показать источник" }).first().click();
    await expectNoOverflow(page, "320 success + source open");

    for (const viewport of [
      { width: 360, height: 800 },
      { width: 375, height: 812 },
      { width: 414, height: 896 },
      { width: 430, height: 932 },
      { width: 820, height: 1180 },
      { width: 1536, height: 864 },
      { width: 2560, height: 1440 },
    ]) {
      await page.setViewportSize(viewport);
      await page.goto("/demo");
      await expectNoOverflow(page, `${viewport.width}x${viewport.height} empty`);
      await page.locator('[data-demo="success"]').click();
      await expect(page.getByText("4 задачи", { exact: true })).toBeVisible();
      await expectNoOverflow(page, `${viewport.width}x${viewport.height} success`);
      await page.locator('[data-demo="error"]').click();
      await expectNoOverflow(page, `${viewport.width}x${viewport.height} error`);
    }
  });
});
