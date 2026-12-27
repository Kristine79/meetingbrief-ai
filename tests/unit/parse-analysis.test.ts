import { describe, expect, it } from "vitest";

import { AnalysisValidationError } from "@/lib/server/analysis/errors";
import { parseRawAnalysisOutput } from "@/lib/server/analysis/parse-analysis";

const validOutput = {
  summary: "Команда договорилась о релизе.",
  tasks: [
    {
      title: "Подготовить макет",
      assignee: "Аня",
      assigneeEvidence: "Аня подготовит макет",
      deadline: null,
      deadlineEvidence: null,
      evidence: "Аня подготовит макет",
    },
  ],
};

function expectReason(fn: () => unknown, reason: string) {
  try {
    fn();
    throw new Error("Ожидалась ошибка AnalysisValidationError");
  } catch (error) {
    expect(error).toBeInstanceOf(AnalysisValidationError);
    expect((error as AnalysisValidationError).reason).toBe(reason);
  }
}

describe("parseRawAnalysisOutput", () => {
  it("разбирает корректный JSON", () => {
    expect(parseRawAnalysisOutput(JSON.stringify(validOutput))).toEqual(validOutput);
  });

  it.each([
    "",
    "не json",
    "{",
    '{"summary": "Итог", "tasks": []',
    '```json\n{"summary":"Итог","tasks":[]}\n```',
    'Вот результат: {"summary":"Итог","tasks":[]}',
  ])("отклоняет невалидный JSON без попыток «починить»: %j", (content) => {
    expectReason(() => parseRawAnalysisOutput(content), "invalid_json");
  });

  it.each([
    ["не хватает tasks", { summary: "Итог" }],
    ["tasks не массив", { summary: "Итог", tasks: {} }],
    ["лишнее поле", { ...validOutput, debug: true }],
    [
      "неизвестное поле задачи",
      { summary: "Итог", tasks: [{ ...validOutput.tasks[0], owner: "Аня" }] },
    ],
    [
      "пропущено поле assigneeEvidence",
      {
        summary: "Итог",
        tasks: [
          {
            title: "Сделать",
            assignee: null,
            deadline: null,
            deadlineEvidence: null,
            evidence: "Сделать",
          },
        ],
      },
    ],
  ])("отклоняет структурно неверный JSON: %s", (_name, payload) => {
    expectReason(() => parseRawAnalysisOutput(JSON.stringify(payload)), "schema_mismatch");
  });

  it("не принимает JSON-массив или примитив", () => {
    expectReason(() => parseRawAnalysisOutput("[]"), "schema_mismatch");
    expectReason(() => parseRawAnalysisOutput('"строка"'), "schema_mismatch");
    expectReason(() => parseRawAnalysisOutput("null"), "schema_mismatch");
  });
});
