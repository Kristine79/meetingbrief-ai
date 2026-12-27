import { describe, expect, it } from "vitest";

import { AnalysisValidationError } from "@/lib/server/analysis/errors";
import { validateAnalysisEvidence } from "@/lib/server/analysis/validate-evidence";
import type { RawMeetingAnalysis, RawMeetingTask } from "@/lib/shared/schemas";

const CONTROL_TRANSCRIPT =
  "Договорились выпустить первую версию в пятницу.\nАня подготовит макет, Борис проверит форму.";

function rawTask(overrides: Partial<RawMeetingTask> = {}): RawMeetingTask {
  return {
    title: "Подготовить макет",
    assignee: "Аня",
    assigneeEvidence: "Аня подготовит макет",
    deadline: null,
    deadlineEvidence: null,
    evidence: "Аня подготовит макет",
    ...overrides,
  };
}

function rawAnalysis(
  tasks: RawMeetingTask[],
  summary = "Команда договорилась о релизе.",
): RawMeetingAnalysis {
  return { summary, tasks };
}

function expectEvidenceError(fn: () => unknown) {
  try {
    fn();
    throw new Error("Ожидалась ошибка AnalysisValidationError");
  } catch (error) {
    expect(error).toBeInstanceOf(AnalysisValidationError);
    expect((error as AnalysisValidationError).reason).toBe("evidence_not_found");
  }
}

describe("validateAnalysisEvidence — контрольный пример", () => {
  it("сохраняет обе подтверждённые задачи и не переносит пятницу в сроки", () => {
    const raw = rawAnalysis([
      rawTask(),
      rawTask({
        title: "Проверить форму",
        assignee: "Борис",
        assigneeEvidence: "Борис проверит форму",
        evidence: "Борис проверит форму",
      }),
    ]);

    const result = validateAnalysisEvidence(raw, CONTROL_TRANSCRIPT);

    expect(result).toEqual({
      summary: "Команда договорилась о релизе.",
      tasks: [
        {
          title: "Подготовить макет",
          assignee: "Аня",
          deadline: null,
          evidence: "Аня подготовит макет",
        },
        {
          title: "Проверить форму",
          assignee: "Борис",
          deadline: null,
          evidence: "Борис проверит форму",
        },
      ],
    });
  });

  it("пустой список задач — валидный результат", () => {
    expect(validateAnalysisEvidence(rawAnalysis([], "Итог."), CONTROL_TRANSCRIPT)).toEqual({
      summary: "Итог.",
      tasks: [],
    });
  });
});

describe("validateAnalysisEvidence — подтверждение evidence", () => {
  it("допускает различия в пробелах, регистре и «ё/е»", () => {
    const transcript = "Ещё обсудили запуск.\nМария   подготовит  ОТЧЁТ к пятнице.";
    const raw = rawAnalysis(
      [
        rawTask({
          evidence: "мария подготовит отчет к пятнице",
          assignee: "Мария",
          assigneeEvidence: "Мария подготовит ОТЧЁТ",
          deadline: "к пятнице",
          deadlineEvidence: "подготовит отчет к пятнице",
        }),
      ],
      "  Ещё   обсудили запуск.  ",
    );

    const result = validateAnalysisEvidence(raw, transcript);
    expect(result.summary).toBe("Ещё обсудили запуск.");
    expect(result.tasks[0]).toEqual({
      title: "Подготовить макет",
      assignee: "Мария",
      deadline: "к пятнице",
      evidence: "мария подготовит отчет к пятнице",
    });
  });

  it("нормализует пробелы в возвращаемых полях", () => {
    const result = validateAnalysisEvidence(
      rawAnalysis([
        rawTask({
          title: "  Подготовить \n макет ",
          evidence: "  Аня   подготовит макет ",
        }),
      ]),
      CONTROL_TRANSCRIPT,
    );

    expect(result.tasks[0]?.title).toBe("Подготовить макет");
    expect(result.tasks[0]?.evidence).toBe("Аня подготовит макет");
  });

  it("отклоняет весь ответ, если evidence хотя бы одной задачи не найден", () => {
    const raw = rawAnalysis([rawTask(), rawTask({ evidence: "Аня подготовит лендинг" })]);

    expectEvidenceError(() => validateAnalysisEvidence(raw, CONTROL_TRANSCRIPT));
  });

  it("отклоняет ответ, если evidence — пересказ, а не цитата", () => {
    const raw = rawAnalysis([rawTask({ evidence: "Аня сделает макет" })]);
    expectEvidenceError(() => validateAnalysisEvidence(raw, CONTROL_TRANSCRIPT));
  });

  it("отклоняет ответ, если evidence склеен из разных мест через многоточие", () => {
    const raw = rawAnalysis([
      rawTask({ evidence: "выпустить первую версию ... Аня подготовит макет" }),
    ]);
    expectEvidenceError(() => validateAnalysisEvidence(raw, CONTROL_TRANSCRIPT));
  });
});

describe("validateAnalysisEvidence — необязательные поля", () => {
  const transcript =
    "Аня подготовит макет к пятнице. Борис проверит форму. Анализ показал рост. Подготовить отчёт нужно Марии.";

  it("обнуляет assignee, если подтверждающая цитата не найдена в тексте", () => {
    const raw = rawAnalysis([
      rawTask({
        evidence: "Аня подготовит макет к пятнице",
        assigneeEvidence: "Олег подготовит макет",
      }),
    ]);
    const result = validateAnalysisEvidence(raw, transcript);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0]?.assignee).toBeNull();
    expect(result.tasks[0]?.title).toBe("Подготовить макет");
  });

  it("обнуляет assignee, если цитата есть, но имя в ней не упомянуто", () => {
    const raw = rawAnalysis([
      rawTask({
        evidence: "Аня подготовит макет к пятнице",
        assigneeEvidence: "подготовит макет к пятнице",
      }),
    ]);
    expect(validateAnalysisEvidence(raw, transcript).tasks[0]?.assignee).toBeNull();
  });

  it("не подтверждает имя по случайной подстроке в другом слове", () => {
    const raw = rawAnalysis([
      rawTask({
        title: "Подготовить макет",
        evidence: "Аня подготовит макет к пятнице",
        assignee: "Аня",
        assigneeEvidence: "Анализ показал рост",
      }),
    ]);
    expect(validateAnalysisEvidence(raw, transcript).tasks[0]?.assignee).toBeNull();
  });

  it("подтверждает assignee в падежной форме", () => {
    const raw = rawAnalysis([
      rawTask({
        title: "Подготовить отчёт",
        evidence: "Подготовить отчёт нужно Марии",
        assignee: "Мария",
        assigneeEvidence: "Подготовить отчёт нужно Марии",
      }),
    ]);
    expect(validateAnalysisEvidence(raw, transcript).tasks[0]?.assignee).toBe("Мария");
  });

  it("оставляет assignee = null, если модель его не указала", () => {
    const raw = rawAnalysis([
      rawTask({ assignee: null, assigneeEvidence: "Аня подготовит макет" }),
    ]);
    expect(validateAnalysisEvidence(raw, transcript).tasks[0]?.assignee).toBeNull();
  });

  it("подтверждает deadline, если срок входит в подтверждённую цитату", () => {
    const raw = rawAnalysis([
      rawTask({
        title: "Подготовить макет",
        assignee: "Аня",
        assigneeEvidence: "Аня подготовит макет",
        deadline: "к пятнице",
        deadlineEvidence: "Аня подготовит макет к пятнице",
        evidence: "Аня подготовит макет к пятнице",
      }),
    ]);
    const task = validateAnalysisEvidence(raw, transcript).tasks[0];
    expect(task?.deadline).toBe("к пятнице");
    expect(task?.assignee).toBe("Аня");
  });

  it("обнуляет deadline, если значение срока не входит в deadlineEvidence", () => {
    const raw = rawAnalysis([
      rawTask({
        evidence: "Аня подготовит макет к пятнице",
        deadline: "до четверга",
        deadlineEvidence: "Аня подготовит макет к пятнице",
      }),
    ]);
    expect(validateAnalysisEvidence(raw, transcript).tasks[0]?.deadline).toBeNull();
  });

  it("обнуляет deadline, если deadlineEvidence отсутствует в расшифровке", () => {
    const raw = rawAnalysis([
      rawTask({
        evidence: "Аня подготовит макет к пятнице",
        deadline: "к пятнице",
        deadlineEvidence: "Аня подготовит макет к пятнице, как договорились",
      }),
    ]);
    expect(validateAnalysisEvidence(raw, transcript).tasks[0]?.deadline).toBeNull();
  });

  it("оставляет deadline = null, если модель его не указала", () => {
    const raw = rawAnalysis([
      rawTask({
        evidence: "Аня подготовит макет к пятнице",
        deadline: null,
        deadlineEvidence: "Аня подготовит макет к пятнице",
      }),
    ]);
    expect(validateAnalysisEvidence(raw, transcript).tasks[0]?.deadline).toBeNull();
  });

  it("обнуляет только неподтверждённые необязательные поля, не удаляя задачу", () => {
    const raw = rawAnalysis([
      rawTask({
        title: "Подготовить макет",
        assignee: "Аня",
        assigneeEvidence: "Олег подготовит макет",
        deadline: "к пятнице",
        deadlineEvidence: "Аня подготовит макет к пятнице",
        evidence: "Аня подготовит макет к пятнице",
      }),
    ]);
    const result = validateAnalysisEvidence(raw, transcript);
    expect(result.tasks).toHaveLength(1);
    expect(result.tasks[0]).toEqual({
      title: "Подготовить макет",
      assignee: null,
      deadline: "к пятнице",
      evidence: "Аня подготовит макет к пятнице",
    });
  });
});
