import { describe, expect, it } from "vitest";

import {
  buildMarkdownFilename,
  escapeMarkdownInline,
  formatProtocolAsMarkdown,
  formatTasksAsMarkdown,
} from "@/features/meeting-analysis/lib/markdown";
import { buildMeetingProtocol } from "@/features/meeting-analysis/lib/protocol";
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

const DATE = new Date(2026, 4, 7, 9, 5);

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
    const markdown = formatTasksAsMarkdown(buildMeetingProtocol(ANALYSIS, {}, DATE).tasks);

    expect(markdown).toContain("1. **Подготовить макет**");
    expect(markdown).toContain("   - Ответственный: Аня");
    expect(markdown).toContain("   - Срок: не указан");
    expect(markdown).toContain("   - Фрагмент встречи: «Аня подготовит макет»");
    expect(markdown).toContain("2. **Проверить форму**");
    expect(markdown).toContain("   - Ответственный: не указан");
    expect(markdown).toContain("   - Срок: к пятнице");
    expect(markdown).not.toContain("undefined");
    expect(markdown).not.toContain("null");
    expect(markdown).not.toContain("уточнено вручную");
  });

  it("экранирует потенциальную Markdown-разметку из ответа модели", () => {
    const protocol = buildMeetingProtocol(
      {
        summary: "Итог.",
        tasks: [{ ...TASKS[0]!, title: "**Срочно** [ссылка](https://evil.example)" }],
      },
      {},
      DATE,
    );
    const markdown = formatTasksAsMarkdown(protocol.tasks);
    expect(markdown).toContain("\\*\\*Срочно\\*\\* \\[ссылка\\](https://evil.example)");
  });

  it("помечает ручные уточнения только у изменённых полей", () => {
    const protocol = buildMeetingProtocol(
      ANALYSIS,
      {
        "task-1": { assignee: "Мария" },
        "task-2": { assignee: "Иван", deadline: "До пятницы" },
      },
      DATE,
    );
    const markdown = formatTasksAsMarkdown(protocol.tasks);

    expect(markdown).toContain("   - Ответственный: Мария (уточнено вручную)");
    expect(markdown).toContain("   - Срок: не указан\n");
    expect(markdown).toContain("   - Ответственный: Иван (уточнено вручную)");
    expect(markdown).toContain("   - Срок: До пятницы (уточнено вручную)");
    // Цитата-основание не зависит от ручных правок.
    expect(markdown).toContain("   - Фрагмент встречи: «Аня подготовит макет»");
  });
});

describe("formatProtocolAsMarkdown", () => {
  it("собирает полный документ с заголовками и числом задач", () => {
    const markdown = formatProtocolAsMarkdown(buildMeetingProtocol(ANALYSIS, {}, DATE));

    expect(markdown.startsWith("# MeetingBrief — итоги встречи\n")).toBe(true);
    expect(markdown).toContain("Дата формирования отчёта: 7 мая 2026 г.");
    expect(markdown).toContain("## Краткое резюме\n\nКоманда готовит первую версию.");
    expect(markdown).toContain("## Задачи (2)");
    expect(markdown).toContain("1. **Подготовить макет**");
    expect(markdown.endsWith("\n")).toBe(true);
  });

  it("корректно оформляет результат без задач", () => {
    const markdown = formatProtocolAsMarkdown(
      buildMeetingProtocol({ summary: "Итог.", tasks: [] }, {}, DATE),
    );
    expect(markdown).toContain("## Задачи (0)\n\nЗадач не найдено.");
  });

  it("включает ручные уточнения в полный документ", () => {
    const markdown = formatProtocolAsMarkdown(
      buildMeetingProtocol(ANALYSIS, { "task-1": { deadline: "Завтра" } }, DATE),
    );
    expect(markdown).toContain("   - Срок: Завтра (уточнено вручную)");
    expect(markdown).toContain("   - Ответственный: Аня\n");
  });
});

describe("buildMarkdownFilename", () => {
  it("формирует имя файла с датой формирования", () => {
    expect(buildMarkdownFilename(new Date(2026, 4, 7, 9, 5))).toBe("MeetingBrief-2026-05-07.md");
    expect(buildMarkdownFilename(new Date(2026, 11, 31, 23, 59))).toBe(
      "MeetingBrief-2026-12-31.md",
    );
    expect(buildMarkdownFilename(new Date(2026, 0, 1, 0, 0))).toBe("MeetingBrief-2026-01-01.md");
  });
});
