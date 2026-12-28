import { describe, expect, it } from "vitest";

import {
  DECISIONS_SECTION_NOTE,
  EMPTY_VALUE_EXPORT,
  MANUAL_MARKER,
  buildExportFilename,
  buildMeetingProtocol,
  describeManualChanges,
  formatReportDate,
  resolveTaskField,
  stripUnsafeControlChars,
  type MeetingProtocol,
} from "@/features/meeting-analysis/lib/protocol";
import type { MeetingAnalysis } from "@/lib/shared/schemas";

const ANALYSIS: MeetingAnalysis = {
  summary: "Команда готовит запуск личного кабинета.",
  tasks: [
    {
      id: "t-1",
      title: "Подготовить макет",
      assignee: "Мария",
      deadline: "до вторника",
      evidence: "Мария подготовит макет до вторника.",
    },
    {
      id: "t-2",
      title: "Сверстать страницу",
      assignee: null,
      deadline: null,
      evidence: "Верстку забирает Елена.",
    },
  ],
};

const DATE = new Date(2026, 11, 28, 15, 30);

describe("resolveTaskField", () => {
  it("возвращает исходное значение AI, если override не задан", () => {
    expect(resolveTaskField("Мария", undefined)).toEqual({ value: "Мария", manual: false });
    expect(resolveTaskField(null, undefined)).toEqual({ value: null, manual: false });
  });

  it("нормализует ручное значение и помечает его как ручное", () => {
    expect(resolveTaskField("Мария", "  Иван   Петров ")).toEqual({
      value: "Иван Петров",
      manual: true,
    });
    expect(resolveTaskField(null, "До пятницы")).toEqual({ value: "До пятницы", manual: true });
  });

  it("не считает ручным пустое или совпадающее с исходным значение", () => {
    expect(resolveTaskField("Мария", "")).toEqual({ value: "Мария", manual: false });
    expect(resolveTaskField("Мария", "   ")).toEqual({ value: "Мария", manual: false });
    expect(resolveTaskField("Мария", "  Мария ")).toEqual({ value: "Мария", manual: false });
    expect(resolveTaskField(null, "  ")).toEqual({ value: null, manual: false });
  });
});

describe("buildMeetingProtocol", () => {
  it("без ручных уточнений повторяет исходный AI-результат", () => {
    const snapshot = structuredClone(ANALYSIS);
    const protocol = buildMeetingProtocol(ANALYSIS, {}, DATE);

    expect(protocol.generatedAt).toBe(DATE);
    expect(protocol.summary).toBe(ANALYSIS.summary);
    expect(protocol.hasManualEdits).toBe(false);
    expect(protocol.tasks).toHaveLength(2);
    expect(protocol.tasks[0]).toMatchObject({
      id: "t-1",
      number: 1,
      title: "Подготовить макет",
      assignee: "Мария",
      deadline: "до вторника",
      originalAssignee: "Мария",
      originalDeadline: "до вторника",
      assigneeManual: false,
      deadlineManual: false,
      evidence: "Мария подготовит макет до вторника.",
    });
    expect(protocol.tasks[1]).toMatchObject({
      id: "t-2",
      number: 2,
      assignee: null,
      deadline: null,
      originalAssignee: null,
      originalDeadline: null,
      assigneeManual: false,
      deadlineManual: false,
    });

    // Исходный результат не мутируется.
    expect(ANALYSIS).toEqual(snapshot);
  });

  it("применяет ручные уточнения, сохраняя оригинальные значения AI и evidence", () => {
    const snapshot = structuredClone(ANALYSIS);
    const protocol = buildMeetingProtocol(
      ANALYSIS,
      {
        "t-1": { deadline: "  До   пятницы " },
        "t-2": { assignee: "Елена", deadline: "Завтра" },
      },
      DATE,
    );

    expect(protocol.hasManualEdits).toBe(true);

    const first = protocol.tasks[0]!;
    expect(first.assignee).toBe("Мария");
    expect(first.assigneeManual).toBe(false);
    expect(first.deadline).toBe("До пятницы");
    expect(first.deadlineManual).toBe(true);
    expect(first.originalDeadline).toBe("до вторника");
    expect(first.evidence).toBe("Мария подготовит макет до вторника.");

    const second = protocol.tasks[1]!;
    expect(second.assignee).toBe("Елена");
    expect(second.deadline).toBe("Завтра");
    expect(second.assigneeManual).toBe(true);
    expect(second.deadlineManual).toBe(true);
    expect(second.originalAssignee).toBeNull();
    expect(second.originalDeadline).toBeNull();
    expect(second.evidence).toBe("Верстку забирает Елена.");

    expect(ANALYSIS).toEqual(snapshot);
  });

  it("игнорирует пустые уточнения, совпадения с AI и чужие id", () => {
    const protocol = buildMeetingProtocol(
      ANALYSIS,
      {
        "t-1": { assignee: "   ", deadline: "до   вторника" },
        "t-2": { assignee: "" },
        unknown: { assignee: "Кто-то" },
      },
      DATE,
    );

    expect(protocol.hasManualEdits).toBe(false);
    expect(protocol.tasks[0]!.assigneeManual).toBe(false);
    expect(protocol.tasks[0]!.deadlineManual).toBe(false);
    expect(protocol.tasks[1]!.assigneeManual).toBe(false);
    expect(protocol.tasks[1]!.assignee).toBeNull();
  });

  it("корректно работает с пустым списком задач", () => {
    const protocol = buildMeetingProtocol({ summary: "Итог встречи.", tasks: [] }, {}, DATE);
    expect(protocol.tasks).toEqual([]);
    expect(protocol.hasManualEdits).toBe(false);
    expect(protocol.summary).toBe("Итог встречи.");
  });
});

describe("describeManualChanges", () => {
  const protocol: MeetingProtocol = buildMeetingProtocol(
    ANALYSIS,
    {
      "t-1": { assignee: "Ольга" },
      "t-2": { deadline: "После согласования" },
    },
    DATE,
  );

  it("перечисляет только уточнённые вручную поля", () => {
    expect(describeManualChanges(protocol.tasks[0]!)).toBe(`Ответственный (${MANUAL_MARKER})`);
    expect(describeManualChanges(protocol.tasks[1]!)).toBe(`Срок (${MANUAL_MARKER})`);
  });

  it("возвращает прочерк без ручных правок", () => {
    const clean = buildMeetingProtocol(ANALYSIS, {}, DATE);
    expect(describeManualChanges(clean.tasks[0]!)).toBe("—");
  });

  it("перечисляет оба поля, если изменены оба", () => {
    const both = buildMeetingProtocol(
      ANALYSIS,
      { "t-1": { assignee: "Ольга", deadline: "15 января" } },
      DATE,
    );
    expect(describeManualChanges(both.tasks[0]!)).toBe(
      `Ответственный (${MANUAL_MARKER}); Срок (${MANUAL_MARKER})`,
    );
  });
});

describe("служебные форматтеры", () => {
  it("форматирует дату формирования отчёта по-русски", () => {
    expect(formatReportDate(DATE)).toBe("28 декабря 2026 г.");
    expect(formatReportDate(new Date(2026, 4, 7))).toBe("7 мая 2026 г.");
  });

  it("формирует имена файлов MeetingBrief-YYYY-MM-DD.<ext>", () => {
    expect(buildExportFilename("docx", DATE)).toBe("MeetingBrief-2026-12-28.docx");
    expect(buildExportFilename("pdf", DATE)).toBe("MeetingBrief-2026-12-28.pdf");
    expect(buildExportFilename("xlsx", DATE)).toBe("MeetingBrief-2026-12-28.xlsx");
    expect(buildExportFilename("md", DATE)).toBe("MeetingBrief-2026-12-28.md");
    expect(buildExportFilename("pdf", new Date(2026, 0, 5))).toBe("MeetingBrief-2026-01-05.pdf");
  });

  it("удаляет опасные управляющие символы, сохраняя переносы и табуляцию", () => {
    expect(stripUnsafeControlChars("Текст\u0000\u0007\u001B\u007F\nвторая\tстрока")).toBe(
      "Текст\nвторая\tстрока",
    );
  });

  it("константы пустых значений и решений не пустые", () => {
    expect(EMPTY_VALUE_EXPORT).toBe("не указан");
    expect(DECISIONS_SECTION_NOTE).toContain("решения отдельно не выделяются");
  });
});
