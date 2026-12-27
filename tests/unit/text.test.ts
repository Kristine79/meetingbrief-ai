import { describe, expect, it } from "vitest";

import {
  containsNameMention,
  containsNormalizedFragment,
  normalizeForMatch,
  normalizeWhitespace,
} from "@/lib/shared/text";

describe("normalizeWhitespace", () => {
  it("схлопывает пробелы, табы и переводы строк, обрезает края", () => {
    expect(normalizeWhitespace("  Аня \n\t подготовит   макет  ")).toBe("Аня подготовит макет");
  });

  it("приводит Unicode к NFC", () => {
    const decomposed = "и\u0306"; // «й» в разложенной форме
    expect(normalizeWhitespace(decomposed)).toBe("й");
  });
});

describe("normalizeForMatch", () => {
  it("понижает регистр и приравнивает «ё» к «е»", () => {
    expect(normalizeForMatch("ЕЩЁ Ёжик")).toBe("еще ежик");
    expect(normalizeForMatch("  К   ПЯТНИЦЕ ")).toBe("к пятнице");
  });

  it("не удаляет слова и знаки препинания", () => {
    expect(normalizeForMatch("Привет, мир!")).toBe("привет, мир!");
  });
});

describe("containsNormalizedFragment", () => {
  it("находит точную цитату", () => {
    expect(containsNormalizedFragment("Аня подготовит макет", "подготовит макет")).toBe(true);
  });

  it("нечувствителен к регистру, пробелам и «ё/е»", () => {
    const transcript = "Мария: Да, подготовлю финальный макет.\n\nЕщё созвонимся завтра.";
    expect(containsNormalizedFragment(transcript, "подготовлю   ФИНАЛЬНЫЙ макет")).toBe(true);
    expect(containsNormalizedFragment(transcript, "Еще созвонимся")).toBe(true);
  });

  it("не находит пересказ и отсутствующий текст", () => {
    expect(containsNormalizedFragment("Аня подготовит макет", "Аня сделает макет")).toBe(false);
    expect(containsNormalizedFragment("Аня подготовит макет", "")).toBe(false);
    expect(containsNormalizedFragment("Аня подготовит макет", "   ")).toBe(false);
  });
});

describe("containsNameMention", () => {
  it.each([
    ["Аня", "Аня подготовит макет"],
    ["Аня", "Ане поручили макет"],
    ["Аня", "Позвонить Ане"],
    ["Аня", "макет подготовит Аней"],
    ["Аня", "Анной подготовлен макет"],
    ["Борис", "Борис проверит форму"],
    ["Борис", "Борису нужно проверить форму"],
    ["Игорь", "Игорю подключить оплату"],
    ["Мария", "Марией подготовлен макет"],
    ["Алексей", "Алексею написать текст"],
    ["Мария и Игорь", "Игорь подключит оплату"],
    ["Аня, Борис", "Борис проверит форму"],
  ])("подтверждает имя %j в цитате %j", (name, evidence) => {
    expect(containsNameMention(name, evidence)).toBe(true);
  });

  it.each([
    ["Аня", "анализ показал рост конверсии"],
    ["Аня", "Ваня подготовит макет"],
    ["Борис", "Борислав ушёл в отпуск"],
    ["Мария", "маркетинг запустили"],
    ["Аня", ""],
    ["", "Аня подготовит макет"],
  ])("не подтверждает имя %j в цитате %j", (name, evidence) => {
    expect(containsNameMention(name, evidence)).toBe(false);
  });

  it("сравнивает по словам, а не по подстроке", () => {
    expect(containsNameMention("Аня", "неаня")).toBe(false);
  });

  it("консервативно не подтверждает слишком короткие имена", () => {
    expect(containsNameMention("Ян", "январь")).toBe(false);
    expect(containsNameMention("Ли", "лист")).toBe(false);
  });
});
