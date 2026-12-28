import { describe, expect, it } from "vitest";

import { DEMO_SUCCESS_RESULT } from "../../src/features/meeting-analysis/lib/demo";
import { EXAMPLE_TRANSCRIPT } from "../../src/features/meeting-analysis/lib/example";

function normalize(text: string): string {
  return text.normalize("NFC").replace(/ё/giu, "е").replace(/\s+/g, " ").trim().toLowerCase();
}

describe("demo fixture consistency", () => {
  it("keeps ready/stale demo results grounded in the actual example transcript", () => {
    const transcript = normalize(EXAMPLE_TRANSCRIPT);

    expect(DEMO_SUCCESS_RESULT.tasks).toHaveLength(4);
    expect(new Set(DEMO_SUCCESS_RESULT.tasks.map((task) => task.id)).size).toBe(4);

    for (const task of DEMO_SUCCESS_RESULT.tasks) {
      expect(transcript).toContain(normalize(task.evidence));
      expect(normalize(task.evidence)).toContain(normalize(task.assignee ?? ""));
      if (task.deadline !== null) {
        expect(transcript).toContain(normalize(task.deadline));
        expect(normalize(task.evidence)).toContain(normalize(task.deadline));
      }
    }

    expect(DEMO_SUCCESS_RESULT.summary).toContain("первую версию личного кабинета");
    expect(DEMO_SUCCESS_RESULT.summary).toContain("сверстает главную страницу");
  });

  it("includes Elena's layout task from the source transcript without inventing a deadline", () => {
    const layoutTask = DEMO_SUCCESS_RESULT.tasks.find(
      (task) => task.title === "Сверстать главную страницу",
    );

    expect(layoutTask).toMatchObject({
      assignee: "Елена",
      deadline: null,
      evidence: "Игорь: Нет, верстку забирает Елена.",
    });
    expect(normalize(EXAMPLE_TRANSCRIPT)).toContain(
      "нет, верстку забирает елена. я подключаю оплату. подключу тестовый платежный модуль к пятнице.",
    );
  });

  it("does not include cancelled or already completed actions", () => {
    const titles = DEMO_SUCCESS_RESULT.tasks.map((task) => task.title);
    expect(titles).not.toContain("Отправить рассылку о запуске");
    expect(titles).not.toContain("Проверить доступы");
  });
});
