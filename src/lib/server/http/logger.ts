import type { ApiErrorCode } from "@/lib/shared/schemas";

export interface AnalysisLogEntry {
  requestId: string;
  status: number;
  durationMs: number;
  errorCode: ApiErrorCode | null;
  provider: string | null;
  model: string | null;
}

/**
 * Безопасное структурное логирование: только метаданные запроса.
 * Текст встречи, ответы модели, API-ключи, IP и заголовки не логируются.
 */
export function logAnalysisEvent(entry: AnalysisLogEntry): void {
  const payload = JSON.stringify({
    event: "meeting_analysis",
    requestId: entry.requestId,
    status: entry.status,
    durationMs: Math.max(0, Math.round(entry.durationMs)),
    errorCode: entry.errorCode,
    provider: entry.provider,
    model: entry.model,
  });

  if (entry.status >= 500) {
    console.error(payload);
  } else if (entry.status >= 400) {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}
