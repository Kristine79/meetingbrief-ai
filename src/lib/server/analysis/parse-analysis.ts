import { rawMeetingAnalysisSchema, type RawMeetingAnalysis } from "@/lib/shared/schemas";

import { AnalysisValidationError } from "./errors";

/**
 * Безопасный разбор ответа LLM: никакого eval, только JSON.parse в try/catch
 * и немедленная Zod-проверка структуры и размеров полей.
 */
export function parseRawAnalysisOutput(content: string): RawMeetingAnalysis {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(content);
  } catch {
    throw new AnalysisValidationError("invalid_json");
  }

  const parsed = rawMeetingAnalysisSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new AnalysisValidationError("schema_mismatch");
  }

  return parsed.data;
}
