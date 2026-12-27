import { MAX_TRANSCRIPT_LENGTH } from "@/lib/shared/constants";

export type TranscriptValidationResult =
  { ok: true; value: string } | { ok: false; reason: "empty" | "too_long"; message: string };

function formatNumber(value: number): string {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, "\u00A0");
}

export function formatCharacterCount(value: number): string {
  return formatNumber(value);
}

/**
 * Проверка текста встречи. Одна и та же функция используется на клиенте
 * (чтобы не отправлять заведомо некорректный запрос) и на сервере.
 */
export function validateTranscript(
  rawTranscript: string,
  maxLength: number = MAX_TRANSCRIPT_LENGTH,
): TranscriptValidationResult {
  if (rawTranscript.trim().length === 0) {
    return {
      ok: false,
      reason: "empty",
      message:
        "Вставьте расшифровку встречи — поле не может быть пустым или состоять из одних пробелов.",
    };
  }

  if (rawTranscript.length > maxLength) {
    const excess = rawTranscript.length - maxLength;
    return {
      ok: false,
      reason: "too_long",
      message: `Текст слишком длинный: ${formatNumber(rawTranscript.length)} из ${formatNumber(maxLength)} символов. Сократите его на ${formatNumber(excess)}.`,
    };
  }

  return { ok: true, value: rawTranscript.trim() };
}
