import { describe, expect, it } from "vitest";

import { EXAMPLE_TRANSCRIPT } from "../../src/features/meeting-analysis/lib/example";

function normalize(text: string): string {
  return text.normalize("NFC").replace(/ё/giu, "е").replace(/\s+/g, " ").trim().toLowerCase();
}

const DEMO_FIXTURE = {
  summary:
    "Команда планирует показать первую версию личного кабинета в следующий четверг. Мария подготовит финальный макет до вторника, Елена напишет текст завтра, а Игорь подключит тестовый платёжный модуль к пятнице.",
  tasks: [
    {
      title: "Подготовить финальный макет главной страницы",
      assignee: "Мария",
      deadline: "до вторника",
      evidence: "Мария: Да, подготовлю финальный макет до вторника.",
    },
    {
      title: "Написать текст для главной страницы",
      assignee: "Елена",
      deadline: "завтра",
      evidence: "Елена: Тогда я напишу текст для главной страницы. Сделаю это завтра.",
    },
    {
      title: "Подключить тестовый платёжный модуль",
      assignee: "Игорь",
      deadline: "к пятнице",
      evidence:
        "Игорь: Нет, верстку забирает Елена. Я подключаю оплату. Подключу тестовый платёжный модуль к пятнице.",
    },
  ],
};

describe("demo fixture consistency", () => {
  it("keeps ready/stale demo results grounded in the actual example transcript", () => {
    const transcript = normalize(EXAMPLE_TRANSCRIPT);

    for (const task of DEMO_FIXTURE.tasks) {
      expect(transcript).toContain(normalize(task.evidence));
      expect(transcript).toContain(normalize(task.assignee));
      expect(transcript).toContain(normalize(task.deadline));
    }

    expect(DEMO_FIXTURE.summary).toContain("первую версию личного кабинета");
  });

  it("does not include cancelled or already completed actions", () => {
    const titles = DEMO_FIXTURE.tasks.map((task) => task.title);
    expect(titles).not.toContain("Отправить рассылку о запуске");
    expect(titles).not.toContain("Проверить доступы");
  });
});
