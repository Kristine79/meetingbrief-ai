/**
 * Осторожная нормализация для сравнения цитат с исходным текстом.
 * Мы не удаляем слова и не меняем смысл: только Unicode NFC, пробелы,
 * регистр и различие «е/ё» на этапе сравнения.
 */
export function normalizeWhitespace(value: string): string {
  return value.normalize("NFC").replace(/\s+/g, " ").trim();
}

export function normalizeForMatch(value: string): string {
  return normalizeWhitespace(value).replace(/ё/g, "е").replace(/Ё/g, "Е").toLowerCase();
}

export function containsNormalizedFragment(haystack: string, needle: string): boolean {
  const normalizedNeedle = normalizeForMatch(needle);
  if (normalizedNeedle.length === 0) return false;
  return normalizeForMatch(haystack).includes(normalizedNeedle);
}

const WORD_SPLIT = /[^\p{L}\p{N}]+/u;

function tokenMatchesWord(token: string, word: string): boolean {
  if (word === token) return true;

  // Прямое начало слова: «Борис» → «Борису/Бориса/Борисом», «Мария» → «Марии».
  // Ограничение по длине отсекает другие имена с тем же префиксом («Борислав»).
  if (word.startsWith(token)) {
    return word.length <= token.length + 2;
  }

  // Имена на -а/-я/-й/-ь: «Аня» → «Ане/Аню/Аней», «Игорь» → «Игорю/Игоря».
  // Короткий допуск по длине не даёт совпасть с обычными словами («анализ»).
  if (/[аяйь]$/.test(token) && token.length >= 3) {
    const stem = token.slice(0, -1);
    return word.startsWith(stem) && word.length >= stem.length && word.length <= token.length + 2;
  }

  return false;
}

/**
 * Эвристика для подтверждения имени в цитате: допускает простые падежные формы
 * («Аня» → «Ане», «Борис» → «Борису»). Это не морфологический анализатор:
 * если имя не удалось уверенно сопоставить, поле лучше обнулить, чем принять
 * ложное подтверждение. Сравнение идёт по словам, а не по подстроке.
 */
export function containsNameMention(name: string, evidence: string): boolean {
  // Слишком короткие токены (1–2 буквы) не подтверждаем: риск ложного совпадения
  // с обычным словом выше, чем польза. Такое имя безопаснее обнулить.
  const nameTokens = normalizeForMatch(name)
    .split(WORD_SPLIT)
    .filter((token) => token.length >= 3);
  if (nameTokens.length === 0) return false;

  const evidenceWords = normalizeForMatch(evidence).split(WORD_SPLIT).filter(Boolean);
  if (evidenceWords.length === 0) return false;

  return nameTokens.some((token) => evidenceWords.some((word) => tokenMatchesWord(token, word)));
}
