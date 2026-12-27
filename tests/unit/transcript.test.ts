import { describe, expect, it } from "vitest";

import { validateTranscript, formatCharacterCount } from "@/lib/shared/transcript";

describe("validateTranscript", () => {
  it("отклоняет пустую строку", () => {
    const result = validateTranscript("");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("empty");
      expect(result.message).toContain("Вставьте расшифровку");
    }
  });

  it.each([" ", "\n\t  \n", "\u00A0\u00A0"])(
    "отклоняет строку из одних пробельных символов: %j",
    (value) => {
      const result = validateTranscript(value);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.reason).toBe("empty");
    },
  );

  it("обрезает пробелы по краям у корректного текста", () => {
    const result = validateTranscript("  Привет, команда!\n  ");
    expect(result).toEqual({ ok: true, value: "Привет, команда!" });
  });

  it("допускает текст ровно на границе лимита", () => {
    const text = "а".repeat(20);
    expect(validateTranscript(text, 20)).toEqual({ ok: true, value: text });
  });

  it("отклоняет текст длиннее лимита и сообщает, на сколько его сократить", () => {
    const result = validateTranscript("а".repeat(25), 20);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.reason).toBe("too_long");
      expect(result.message).toContain("25");
      expect(result.message).toContain("20");
      expect(result.message).toContain("5");
    }
  });

  it("учитывает пробелы по краям при проверке длины", () => {
    const result = validateTranscript("а".repeat(20) + "   ", 20);
    expect(result.ok).toBe(false);
  });

  it("по умолчанию использует лимит 12 000 символов", () => {
    expect(validateTranscript("а".repeat(12_000)).ok).toBe(true);
    expect(validateTranscript("а".repeat(12_001)).ok).toBe(false);
  });
});

describe("formatCharacterCount", () => {
  it("группирует тысячи неразрывным пробелом", () => {
    expect(formatCharacterCount(999)).toBe("999");
    expect(formatCharacterCount(1000)).toBe("1\u00A0000");
    expect(formatCharacterCount(12_000)).toBe("12\u00A0000");
    expect(formatCharacterCount(1_234_567)).toBe("1\u00A0234\u00A0567");
  });
});
