import { describe, expect, it } from "vitest";

import { DEMO_SUCCESS_RESULT } from "@/features/meeting-analysis/lib/demo";
import { findEvidenceMatches, getEvidenceContext } from "@/features/meeting-analysis/lib/evidence";
import { EXAMPLE_TRANSCRIPT } from "@/features/meeting-analysis/lib/example";

describe("findEvidenceMatches", () => {
  it("находит точное совпадение и возвращает позиции в исходном тексте", () => {
    const transcript = "Вступление.\nАня подготовит макет до среды.\nКонец.";
    const evidence = "Аня подготовит макет";
    const result = findEvidenceMatches(transcript, evidence);

    expect(result.total).toBe(1);
    expect(result.matches).toHaveLength(1);
    const match = result.matches[0]!;
    expect(transcript.slice(match.start, match.end)).toBe(evidence);
  });

  it("не зависит от регистра и различия е/ё", () => {
    const transcript = "ЕЩЁ раз: Мария подготовит отчёт. Еще раз: Мария подготовит отчёт.";
    const result = findEvidenceMatches(transcript, "Еще раз: Мария подготовит отчёт");

    expect(result.total).toBe(2);
    expect(result.matches.map((match) => transcript.slice(match.start, match.end))).toEqual([
      "ЕЩЁ раз: Мария подготовит отчёт",
      "Еще раз: Мария подготовит отчёт",
    ]);
  });

  it("допускает любые пробелы и переносы строк между словами", () => {
    const transcript = "Аня   подготовит\nмакет   до среды.";
    const result = findEvidenceMatches(transcript, "Аня подготовит макет");

    expect(result.total).toBe(1);
    const match = result.matches[0]!;
    expect(transcript.slice(match.start, match.end)).toBe("Аня   подготовит\nмакет");
  });

  it("возвращает все совпадения и не выбирает одно произвольно", () => {
    const transcript = "Аня подготовит макет к среде. Напоминание: Аня подготовит макет к пятнице.";
    const result = findEvidenceMatches(transcript, "Аня подготовит макет");

    expect(result.total).toBe(2);
    expect(result.matches).toHaveLength(2);
    expect(result.matches[0]!.start).toBeLessThan(result.matches[1]!.start);
    for (const match of result.matches) {
      expect(transcript.slice(match.start, match.end)).toBe("Аня подготовит макет");
    }
  });

  it("ограничивает число возвращаемых позиций, сохраняя общее количество", () => {
    const transcript = Array.from({ length: 5 }, () => "сделать отчёт").join("; ");
    const result = findEvidenceMatches(transcript, "сделать отчёт", 2);

    expect(result.total).toBe(5);
    expect(result.matches).toHaveLength(2);
  });

  it("возвращает пустой результат, если цитата не найдена или пуста", () => {
    expect(findEvidenceMatches("Текст встречи.", "Такой фразы нет")).toEqual({
      matches: [],
      total: 0,
    });
    expect(findEvidenceMatches("Текст встречи.", "   ")).toEqual({ matches: [], total: 0 });
    expect(findEvidenceMatches("", "Текст")).toEqual({ matches: [], total: 0 });
  });

  it("ищет спецсимволы и знаки пунктуации буквально, а не как regex", () => {
    const transcript = "Бюджет: C++ (v2.0) [beta] — $100? Да.";
    const result = findEvidenceMatches(transcript, "C++ (v2.0) [beta] — $100?");

    expect(result.total).toBe(1);
    expect(result.matches[0]).toEqual({
      start: transcript.indexOf("C++"),
      end: transcript.indexOf("?") + 1,
    });
  });

  it("находит evidence всех демо-задач в демо-транскрипте", () => {
    for (const task of DEMO_SUCCESS_RESULT.tasks) {
      const result = findEvidenceMatches(EXAMPLE_TRANSCRIPT, task.evidence);
      expect(result.total, `цитата задачи ${task.id}`).toBeGreaterThanOrEqual(1);
    }
  });
});

describe("getEvidenceContext", () => {
  it("возвращает короткий контекст без обрезки для маленького текста", () => {
    const transcript = "Начало. Аня подготовит макет. Конец.";
    const match = { start: transcript.indexOf("Аня"), end: transcript.indexOf("макет") + 5 };
    const context = getEvidenceContext(transcript, match);

    expect(context.matched).toBe("Аня подготовит макет");
    expect(context.before).toBe("Начало. ");
    expect(context.after).toBe(". Конец.");
    expect(context.truncatedBefore).toBe(false);
    expect(context.truncatedAfter).toBe(false);
  });

  it("обрезает длинный контекст по границам слов и выставляет флаги", () => {
    const words = Array.from({ length: 40 }, (_, index) => `слово${index + 1}`);
    const transcript = `${words.slice(0, 20).join(" ")} ЦЕЛЬ ${words.slice(20).join(" ")}`;
    const start = transcript.indexOf("ЦЕЛЬ");
    const context = getEvidenceContext(transcript, { start, end: start + 4 }, 30);

    expect(context.matched).toBe("ЦЕЛЬ");
    expect(context.truncatedBefore).toBe(true);
    expect(context.truncatedAfter).toBe(true);
    expect(context.before.startsWith("слово")).toBe(true);
    expect(context.before.endsWith(" ")).toBe(true);
    expect(context.after.startsWith(" ")).toBe(true);
    const afterWords = context.after.trim().split(/\s+/);
    expect(afterWords[0]).toBe("слово21");
    expect(afterWords.every((word) => /^слово\d+$/.test(word))).toBe(true);
    expect(context.before.length).toBeLessThanOrEqual(30);
    expect(context.after.length).toBeLessThanOrEqual(30);
  });
});
