import { describe, expect, it } from "vitest";

import { LLMError } from "@/lib/server/llm/errors";
import type { StructuredGenerationInput } from "@/lib/server/llm/provider";
import { createTestMockProvider, isMockLLMEnabled } from "@/lib/server/llm/test-mock-provider";

const CONTROL_TRANSCRIPT =
  "Договорились выпустить первую версию в пятницу.\nАня подготовит макет, Борис проверит форму.";

function inputFor(transcript: string): StructuredGenerationInput {
  return {
    schemaName: "meeting_analysis",
    jsonSchema: {},
    systemPrompt: "system",
    userPrompt: `Ниже — расшифровка.\n--- НАЧАЛО РАСШИФРОВКИ ---\n${transcript}\n--- КОНЕЦ РАСШИФРОВКИ ---`,
    strict: true,
  };
}

describe("isMockLLMEnabled", () => {
  it("включается только при ENABLE_MOCK_LLM=true в development/test", () => {
    expect(isMockLLMEnabled({ ENABLE_MOCK_LLM: "true", NODE_ENV: "development" })).toBe(true);
    expect(isMockLLMEnabled({ ENABLE_MOCK_LLM: "true", NODE_ENV: "test" })).toBe(true);
  });

  it("никогда не включается в production", () => {
    expect(isMockLLMEnabled({ ENABLE_MOCK_LLM: "true", NODE_ENV: "production" })).toBe(false);
  });

  it("не включается без явного флага или с другим значением", () => {
    expect(isMockLLMEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(isMockLLMEnabled({ ENABLE_MOCK_LLM: "1", NODE_ENV: "development" })).toBe(false);
    expect(isMockLLMEnabled({ ENABLE_MOCK_LLM: "true" })).toBe(false);
  });
});

describe("createTestMockProvider", () => {
  const provider = createTestMockProvider();

  it("возвращает контрольный результат для контрольной расшифровки", async () => {
    const raw = JSON.parse(await provider.generateStructured(inputFor(CONTROL_TRANSCRIPT))) as {
      summary: string;
      tasks: Array<Record<string, unknown>>;
    };

    expect(raw.summary).toContain("пятницу");
    expect(raw.tasks).toHaveLength(2);
    expect(raw.tasks[0]).toMatchObject({
      title: "Подготовить макет",
      assignee: "Аня",
      assigneeEvidence: "Аня подготовит макет",
      deadline: null,
      deadlineEvidence: null,
    });
    expect(raw.tasks[1]).toMatchObject({
      title: "Проверить форму",
      assignee: "Борис",
      deadline: null,
    });
  });

  it("для демонстрационной расшифровки возвращает 4 задачи, включая вёрстку Елены", async () => {
    const raw = JSON.parse(
      await provider.generateStructured(
        inputFor(
          "Мария: Да, подготовлю финальный макет до вторника.\nЕлена: Тогда я напишу текст для главной страницы. Сделаю это завтра.\nИгорь: Нет, верстку забирает Елена. Я подключаю оплату. Подключу тестовый платёжный модуль к пятнице.",
        ),
      ),
    ) as { summary: string; tasks: Array<Record<string, unknown>> };

    expect(raw.tasks).toHaveLength(4);
    expect(raw.tasks[2]).toMatchObject({
      title: "Сверстать главную страницу",
      assignee: "Елена",
      assigneeEvidence: "Игорь: Нет, верстку забирает Елена.",
      deadline: null,
      deadlineEvidence: null,
      evidence: "Игорь: Нет, верстку забирает Елена.",
    });
  });

  it("поддерживает маркеры NO_TASKS, ERROR, SLOW и FAIL_ONCE", async () => {
    const noTasks = JSON.parse(
      await provider.generateStructured(inputFor("Обсудили планы. [MOCK:NO_TASKS]")),
    ) as { tasks: unknown[] };
    expect(noTasks.tasks).toEqual([]);

    await expect(
      provider.generateStructured(inputFor("Текст встречи. [MOCK:ERROR]")),
    ).rejects.toMatchObject({ kind: "unavailable" });

    const uniqueTranscript = `Проверка повтора ${Date.now()}-${Math.random()} [MOCK:FAIL_ONCE]`;
    await expect(provider.generateStructured(inputFor(uniqueTranscript))).rejects.toBeInstanceOf(
      LLMError,
    );
    const retried = JSON.parse(await provider.generateStructured(inputFor(uniqueTranscript))) as {
      tasks: unknown[];
    };
    expect(retried.tasks).toEqual([]);
  });

  it("прерывает медленный ответ по внешнему signal", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      provider.generateStructured(inputFor("Текст [MOCK:SLOW]"), { signal: controller.signal }),
    ).rejects.toMatchObject({ kind: "timeout" });
  });

  it("для незнакомого текста возвращает пустой список задач, а не выдумывает их", async () => {
    const raw = JSON.parse(
      await provider.generateStructured(inputFor("Просто обсудили погоду.")),
    ) as { summary: string; tasks: unknown[] };
    expect(raw.summary.length).toBeGreaterThan(0);
    expect(raw.tasks).toEqual([]);
  });
});
