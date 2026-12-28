import { expect, test, type Page } from "@playwright/test";

const CONTROL =
  "Договорились выпустить первую версию в пятницу.\nАня подготовит макет, Борис проверит форму.";

const EXAMPLE_FRAGMENT = "Встреча по подготовке запуска личного кабинета";

async function gotoHome(page: Page) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Расшифровка встречи" })).toBeVisible();
}

test.describe("MeetingBrief", () => {
  test("desktop: пустое состояние, валидация, успешный анализ контрольного примера, evidence", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 1200 });
    await gotoHome(page);

    await expect(page.getByText("Здесь появится протокол")).toBeVisible();
    await expect(page.getByRole("button", { name: "Составить протокол" })).toBeVisible();
    await page.screenshot({ path: "docs/screenshots/desktop-empty.png", fullPage: true });

    // Пустой submit не отправляет запрос.
    let analyzeCalls = 0;
    page.on("request", (req) => {
      if (req.url().includes("/api/analyze")) analyzeCalls += 1;
    });
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(
      page.getByText("Вставьте расшифровку встречи — поле не может быть пустым"),
    ).toBeVisible();
    expect(analyzeCalls).toBe(0);

    // Успешный анализ контрольного примера (через mock).
    await page.getByLabel("Текст расшифровки встречи").fill(CONTROL);
    await page.getByRole("button", { name: "Составить протокол" }).click();

    await expect(
      page.getByText("Команда договорилась выпустить первую версию в пятницу."),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Подготовить макет" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Проверить форму" })).toBeVisible();
    await expect(page.getByText("Аня", { exact: true })).toBeVisible();
    await expect(page.getByText("Борис", { exact: true })).toBeVisible();
    await expect(page.getByText("Не указан").first()).toBeVisible();
    await expect(page.getByText("2 задачи", { exact: true })).toBeVisible();

    // Evidence раскрывается по клику.
    const evidenceButtons = page.getByRole("button", { name: "Фрагмент встречи" });
    await expect(evidenceButtons).toHaveCount(2);
    await evidenceButtons.nth(0).click();
    await expect(page.getByText("«Аня подготовит макет»")).toBeVisible();

    await page.screenshot({ path: "docs/screenshots/desktop-success.png", fullPage: true });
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
    await page.screenshot({ path: "docs/screenshots/desktop-error.png", fullPage: true });

    await page.getByRole("button", { name: "Повторить анализ" }).click();
    await expect(
      page.getByText("Команда договорилась выпустить первую версию в пятницу."),
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "Подготовить макет" })).toBeVisible();
  });

  test("mobile: пустое состояние и успешный результат без горизонтального переполнения", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoHome(page);
    await page.screenshot({ path: "docs/screenshots/mobile-empty.png", fullPage: true });

    const noOverflowEmpty = await page.evaluate(() => {
      const el = document.documentElement;
      return el.scrollWidth <= el.clientWidth + 2;
    });
    expect(noOverflowEmpty).toBe(true);

    await page.getByRole("button", { name: "Загрузить пример" }).click();
    await expect(page.getByLabel("Текст расшифровки встречи")).toHaveValue(
      new RegExp(EXAMPLE_FRAGMENT.slice(0, 30)),
    );
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(page.getByText("Команда готовит демо личного кабинета")).toBeVisible();
    await expect(page.getByText("4 задачи", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Сверстать главную страницу" })).toBeVisible();

    const noOverflowSuccess = await page.evaluate(() => {
      const el = document.documentElement;
      return el.scrollWidth <= el.clientWidth + 2;
    });
    expect(noOverflowSuccess).toBe(true);
    await page.screenshot({ path: "docs/screenshots/mobile-success.png", fullPage: true });
  });

  test("кнопки копирования, экспорт markdown и stale-состояние после редактирования", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoHome(page);

    await page.getByLabel("Текст расшифровки встречи").fill(CONTROL);
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(page.getByRole("heading", { name: "Подготовить макет" })).toBeVisible();

    await page.getByRole("button", { name: "Копировать" }).click();
    await page.getByRole("button", { name: "Резюме" }).click();
    // Даем время на отображение уведомления о копировании
    await page.waitForTimeout(500);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Скачать .md" }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^meetingbrief-.*\.md$/);

    // Редактирование после результата делает его устаревшим.
    await page.getByLabel("Текст расшифровки встречи").fill(CONTROL + "\nДобавили новый пункт.");
    await expect(page.getByText("Текст расшифровки изменился после запуска")).toBeVisible();
    await expect(page.getByRole("button", { name: "Скачать .md" })).toBeDisabled();
  });

  test("пустой список задач показывает корректное пустое состояние", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoHome(page);
    await page.getByLabel("Текст расшифровки встречи").fill("Обсудили планы. [MOCK:NO_TASKS]");
    await page.getByRole("button", { name: "Составить протокол" }).click();
    await expect(page.getByText("Задач не найдено")).toBeVisible();
    await expect(page.getByText("0 задач", { exact: true })).toBeVisible();
  });
});
