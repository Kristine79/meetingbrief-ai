import {
  MAX_TRANSCRIPT_LENGTH,
  MAX_TRANSCRIPT_LENGTH_LIMIT,
  MIN_TRANSCRIPT_LENGTH,
} from "@/lib/shared/constants";

export type EnvRecord = Readonly<Record<string, string | undefined>>;

/**
 * Лимит текста встречи из env MAX_TRANSCRIPT_LENGTH.
 * Некорректное значение не роняет приложение: используется безопасный default.
 * Страница читает его как Server Component и передаёт в UI, сервер проверяет независимо.
 */
export function getMaxTranscriptLength(env: EnvRecord = process.env): number {
  const rawValue = env.MAX_TRANSCRIPT_LENGTH;
  if (rawValue === undefined || !/^\d+$/.test(rawValue.trim())) {
    return MAX_TRANSCRIPT_LENGTH;
  }
  const parsed = Number(rawValue.trim());
  if (
    !Number.isSafeInteger(parsed) ||
    parsed < MIN_TRANSCRIPT_LENGTH ||
    parsed > MAX_TRANSCRIPT_LENGTH_LIMIT
  ) {
    return MAX_TRANSCRIPT_LENGTH;
  }
  return parsed;
}
