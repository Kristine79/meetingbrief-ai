import { describe, expect, it } from "vitest";

import {
  analyzeRequestSchema,
  apiErrorResponseSchema,
  meetingAnalysisSchema,
  rawMeetingAnalysisSchema,
  rawMeetingTaskSchema,
} from "@/lib/shared/schemas";

const validRawTask = () => ({
  title: "Подготовить макет",
  assignee: "Аня",
  assigneeEvidence: "Аня подготовит макет",
  deadline: null,
  deadlineEvidence: null,
  evidence: "Аня подготовит макет",
});

const validRawAnalysis = () => ({
  summary: "Команда готовит релиз.",
  tasks: [validRawTask()],
});

describe("analyzeRequestSchema", () => {
  it("принимает объект ровно с одним полем transcript", () => {
    expect(analyzeRequestSchema.safeParse({ transcript: "текст" }).success).toBe(true);
  });

  it("пропускает пустую строку до бизнес-валидации", () => {
    expect(analyzeRequestSchema.safeParse({ transcript: "" }).success).toBe(true);
  });

  it.each([
    [{}],
    [{ transcript: 123 }],
    [{ transcript: null }],
    [{ transcript: "текст", model: "evil" }],
    [{ transcript: "текст", url: "https://evil.example" }],
    [{ text: "текст" }],
    ["строка"],
    [null],
  ])("отклоняет некорректное тело: %j", (body) => {
    expect(analyzeRequestSchema.safeParse(body).success).toBe(false);
  });
});

describe("rawMeetingTaskSchema", () => {
  it("принимает корректную задачу с null в необязательных полях", () => {
    expect(rawMeetingTaskSchema.safeParse(validRawTask()).success).toBe(true);
  });

  it("требует все шесть полей, включая null-поля", () => {
    const withoutAssigneeEvidence = { ...validRawTask() };
    delete (withoutAssigneeEvidence as { assigneeEvidence?: unknown }).assigneeEvidence;
    expect(rawMeetingTaskSchema.safeParse(withoutAssigneeEvidence).success).toBe(false);
  });

  it("запрещает пустые строки и пробелы вместо значений", () => {
    expect(rawMeetingTaskSchema.safeParse({ ...validRawTask(), title: "   " }).success).toBe(false);
    expect(rawMeetingTaskSchema.safeParse({ ...validRawTask(), evidence: "" }).success).toBe(false);
    expect(rawMeetingTaskSchema.safeParse({ ...validRawTask(), assignee: "  " }).success).toBe(
      false,
    );
  });

  it("ограничивает длины полей", () => {
    expect(
      rawMeetingTaskSchema.safeParse({ ...validRawTask(), title: "а".repeat(201) }).success,
    ).toBe(false);
    expect(
      rawMeetingTaskSchema.safeParse({ ...validRawTask(), assignee: "а".repeat(121) }).success,
    ).toBe(false);
    expect(
      rawMeetingTaskSchema.safeParse({ ...validRawTask(), deadline: "а".repeat(121) }).success,
    ).toBe(false);
    expect(
      rawMeetingTaskSchema.safeParse({ ...validRawTask(), evidence: "а".repeat(601) }).success,
    ).toBe(false);
  });

  it("запрещает лишние поля", () => {
    expect(rawMeetingTaskSchema.safeParse({ ...validRawTask(), confidence: 0.9 }).success).toBe(
      false,
    );
  });
});

describe("rawMeetingAnalysisSchema", () => {
  it("принимает пустой список задач", () => {
    expect(rawMeetingAnalysisSchema.safeParse({ summary: "Итог.", tasks: [] }).success).toBe(true);
  });

  it("ограничивает резюме и количество задач", () => {
    expect(
      rawMeetingAnalysisSchema.safeParse({ summary: "а".repeat(1501), tasks: [] }).success,
    ).toBe(false);

    const tooManyTasks = {
      summary: "Итог.",
      tasks: Array.from({ length: 31 }, () => validRawTask()),
    };
    expect(rawMeetingAnalysisSchema.safeParse(tooManyTasks).success).toBe(false);
  });

  it("запрещает лишние поля верхнего уровня", () => {
    expect(
      rawMeetingAnalysisSchema.safeParse({ ...validRawAnalysis(), notes: "скрытое" }).success,
    ).toBe(false);
  });
});

describe("публичный контракт и конверт ошибки", () => {
  it("meetingAnalysisSchema принимает DTO с серверным id и без служебных полей", () => {
    const dto = {
      summary: "Итог.",
      tasks: [
        {
          id: "b3c1d2e4-0000-4000-8000-000000000001",
          title: "Подготовить макет",
          assignee: "Аня",
          deadline: null,
          evidence: "Аня подготовит макет",
        },
      ],
    };
    expect(meetingAnalysisSchema.safeParse(dto).success).toBe(true);
  });

  it("meetingAnalysisSchema отклоняет задачи без id", () => {
    const dto = {
      summary: "Итог.",
      tasks: [{ title: "Подготовить макет", assignee: null, deadline: null, evidence: "цитата" }],
    };
    expect(meetingAnalysisSchema.safeParse(dto).success).toBe(false);
  });

  it("apiErrorResponseSchema принимает только известные коды", () => {
    expect(
      apiErrorResponseSchema.safeParse({
        error: { code: "INVALID_AI_RESPONSE", message: "Текст" },
        requestId: "req-1",
      }).success,
    ).toBe(true);
    expect(
      apiErrorResponseSchema.safeParse({
        error: { code: "SOMETHING_ELSE", message: "Текст" },
        requestId: "req-1",
      }).success,
    ).toBe(false);
  });
});
