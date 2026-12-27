import { describe, expect, it } from "vitest";

import {
  buildMarkdownFilename,
  escapeMarkdownInline,
  formatMeetingAnalysisAsMarkdown,
  formatTasksAsMarkdown,
} from "@/features/meeting-analysis/lib/markdown";
import type { MeetingAnalysis, MeetingTask } from "@/lib/shared/schemas";

const TASKS: MeetingTask[] = [
  {
    id: "task-1",
    title: "Подготовить макет",
    assignee: "Аня",
    deadline: null,
    evidence: "Аня подготовит макет",
  },
  {
    id: "task-2",
    title: "Проверить форму",
    assignee: null,
    deadline: "к пятнице",
    evidence: "Борис проверит форму к пятнице",
  },
];

const ANALYSIS: MeetingAnalysis = {
  summary: "Команда готовит первую версию.",
  tasks: TASKS,
};

describe("escapeMarkdownInline", () => {
  it("экранирует управляющие символы Markdown", () => {
    expect(escapeMarkdownInline("**жирный** _курсив_ `код` [ссылка](url) <tag> # | \\")).toBe(
      "\\*\\*жирный\\*\\* \\_курсив\\_ \\`код\\` \\[ссылка\\](url) \\<tag\\> \\# \\| \\\\",
    );
  });

  it("не трогает обычный текст, цифры и кавычки-ёлочки", () => {
    expect(escapeMarkdownInline("Аня подготовит макет №1 — «срочно»!")).toBe(
      "Аня подготовит макет №1 — «срочно»!",
    );
  });
});

describe("formatTasksAsMarkdown", () => {
  it("сообщает об отсутствии задач", () => {
    expect(formatTasksAsMarkdown([])).toBe("Задач не найдено.");
  });

  it("оформляет задачи с явными и отсутствующими полями", () => {
    const markdown = formatTasksAsMarkdown(TASKS);

    expect(markdown).toContain("1. **Подготовить макет**");
    expect(markdown).toContain("   - Ответственный: Аня");
    expect(markdown).toContain("   - Срок: не указан");
    expect(markdown).toContain("   - Фрагмент встречи: «Аня подготовит макет»");
    expect(markdown).toContain("2. **Проверить форму**");
    expect(markdown).toContain("   - Ответственный: не указан");
    expect(markdown).toContain("   - Срок: к пятнице");
    expect(markdown).not.toContain("undefined");
    expect(markdown).not.toContain("null");
  });

  it("экранирует потенциальную Markdown-разметку из ответа модели", () => {
    const markdown = formatTasksAsMarkdown([
      { ...TASKS[0]!, title: "**Срочно** [ссылка](https://evil.example)" },
    ]);
    expect(markdown).toContain("\\*\\*Срочно\\*\\* \\[ссылка\\](https://evil.example)");
  });
});

describe("formatMeetingAnalysisAsMarkdown", () => {
  it("собирает полный документ с заголовками и числом задач", () => {
    const markdown = formatMeetingAnalysisAsMarkdown(ANALYSIS);

    expect(markdown.startsWith("# MeetingBrief — итоги встречи\n")).toBe(true);
    expect(markdown).toContain("## Краткое резюме\n\nКоманда готовит первую версию.");
    expect(markdown).toContain("## Задачи (2)");
    expect(markdown).toContain("1. **Подготовить макет**");
    expect(markdown.endsWith("\n")).toBe(true);
  });

  it("корректно оформляет результат без задач", () => {
    const markdown = formatMeetingAnalysisAsMarkdown({ summary: "Итог.", tasks: [] });
    expect(markdown).toContain("## Задачи (0)\n\nЗадач не найдено.");
  });
});

describe("buildMarkdownFilename", () => {
  it("формирует имя файла с датой и временем", () => {
    expect(buildMarkdownFilename(new Date(2026, 4, 7, 9, 5))).toBe(
      "meetingbrief-2026-05-07-0905.md",
    );
    expect(buildMarkdownFilename(new Date(2026, 11, 31, 23, 59))).toBe(
      "meetingbrief-2026-12-31-2359.md",
    );
  });
});
