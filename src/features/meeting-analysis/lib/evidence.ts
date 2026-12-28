/**
 * Поиск evidence-цитаты в исходном транскрипте для интерактивной проверки источника.
 *
 * Сравнение повторяет серверную нормализацию (регистр, «е/ё», любые пробелы/переносы),
 * но дополнительно возвращает точные позиции в исходном тексте, чтобы подсветить
 * фрагмент без изменения самого транскрипта.
 */

export interface EvidenceMatch {
  /** Индекс начала в исходном тексте (включительно). */
  start: number;
  /** Индекс конца в исходном тексте (не включительно). */
  end: number;
}

export interface EvidenceSearchResult {
  /** Найденные совпадения (не более limit). */
  matches: EvidenceMatch[];
  /** Общее число совпадений в тексте. */
  total: number;
}

export interface EvidenceContext {
  before: string;
  matched: string;
  after: string;
  truncatedBefore: boolean;
  truncatedAfter: boolean;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildEvidencePattern(evidence: string): RegExp | null {
  const tokens = evidence.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;

  const parts = tokens.map((token) =>
    Array.from(token)
      .map((char) => {
        if (char === "е" || char === "Е" || char === "ё" || char === "Ё") {
          return "[еёЕЁ]";
        }
        return escapeRegExp(char);
      })
      .join(""),
  );

  // \s+ допускает переносы строк и повторные пробелы, как и серверная нормализация.
  return new RegExp(parts.join("\\s+"), "gi");
}

/**
 * Ищет все вхождения цитаты в тексте. Возвращает не более limit позиций,
 * но общее количество совпадений, чтобы отличить однозначный источник
 * от неоднозначного (цитата встречается несколько раз).
 */
export function findEvidenceMatches(
  transcript: string,
  evidence: string,
  limit = 10,
): EvidenceSearchResult {
  const pattern = buildEvidencePattern(evidence);
  if (!pattern || transcript.length === 0) return { matches: [], total: 0 };

  const matches: EvidenceMatch[] = [];
  let total = 0;
  let found: RegExpExecArray | null;

  while ((found = pattern.exec(transcript)) !== null) {
    // Защита от зацикливания на пустом совпадении (не должно случаться, но безопасно).
    if (found[0].length === 0) {
      pattern.lastIndex += 1;
      continue;
    }
    total += 1;
    if (matches.length < limit) {
      matches.push({ start: found.index, end: found.index + found[0].length });
    }
  }

  return { matches, total };
}

/** Вырезает контекст вокруг совпадения, не разрывая исходный текст на границе слова. */
export function getEvidenceContext(
  transcript: string,
  match: EvidenceMatch,
  radius = 90,
): EvidenceContext {
  let beforeStart = Math.max(0, match.start - radius);
  const truncatedBefore = beforeStart > 0;
  if (truncatedBefore) {
    const nextSpace = transcript.indexOf(" ", beforeStart);
    if (nextSpace !== -1 && nextSpace < match.start) beforeStart = nextSpace + 1;
  }

  let afterEnd = Math.min(transcript.length, match.end + radius);
  const truncatedAfter = afterEnd < transcript.length;
  if (truncatedAfter) {
    const prevSpace = transcript.lastIndexOf(" ", afterEnd);
    if (prevSpace > match.end) afterEnd = prevSpace;
  }

  return {
    before: transcript.slice(beforeStart, match.start),
    matched: transcript.slice(match.start, match.end),
    after: transcript.slice(match.end, afterEnd),
    truncatedBefore,
    truncatedAfter,
  };
}
