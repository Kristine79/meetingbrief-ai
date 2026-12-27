export type AnalysisValidationReason = "invalid_json" | "schema_mismatch" | "evidence_not_found";

/**
 * Ответ модели не прошёл JSON/Zod/evidence-проверку.
 * Наружу отдаётся только безопасный код 502 INVALID_AI_RESPONSE.
 */
export class AnalysisValidationError extends Error {
  readonly reason: AnalysisValidationReason;

  constructor(reason: AnalysisValidationReason) {
    super(`Analysis validation failed: ${reason}`);
    this.name = "AnalysisValidationError";
    this.reason = reason;
  }
}
