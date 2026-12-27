export type LLMErrorKind =
  | "configuration"
  | "timeout"
  | "rate_limit"
  | "unavailable"
  | "invalid_response"
  | "input_too_large";

/**
 * Внутренняя ошибка LLM-слоя. Сообщение намеренно не содержит сырой ответ
 * провайдера, API-ключ или заголовки запроса.
 */
export class LLMError extends Error {
  readonly kind: LLMErrorKind;
  readonly providerStatus?: number;

  constructor(kind: LLMErrorKind, options: { providerStatus?: number; cause?: unknown } = {}) {
    super(
      `LLM provider error: ${kind}`,
      options.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = "LLMError";
    this.kind = kind;
    if (options.providerStatus !== undefined) {
      this.providerStatus = options.providerStatus;
    }
  }
}
