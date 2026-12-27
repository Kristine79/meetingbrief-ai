export interface StructuredGenerationInput {
  schemaName: string;
  jsonSchema: Record<string, unknown>;
  systemPrompt: string;
  userPrompt: string;
  /** Для Groq GPT-OSS используется strict JSON Schema. */
  strict?: boolean;
}

export interface GenerateOptions {
  signal?: AbortSignal;
}

/**
 * Минимальный транспортный интерфейс LLM.
 * Провайдер возвращает только сырую строку content; JSON parsing,
 * Zod-валидация и проверка evidence находятся выше, в application/domain слое.
 */
export interface LLMProvider {
  readonly id: string;
  readonly model: string;
  generateStructured(input: StructuredGenerationInput, options?: GenerateOptions): Promise<string>;
}
