import { AnalysisValidationError } from "@/lib/server/analysis/errors";
import { LLMError } from "@/lib/server/llm/errors";
import type { ApiErrorCode } from "@/lib/shared/schemas";

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly headers?: Record<string, string>;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    headers?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    if (headers) this.headers = headers;
  }
}

export interface MappedApiError {
  status: number;
  code: ApiErrorCode;
  message: string;
  headers?: Record<string, string>;
  providerStatus?: number;
}

const MESSAGES = {
  invalidAiResponse:
    "AI вернул ответ, который не удалось надёжно сверить с текстом встречи. Попробуйте повторить анализ.",
  providerUnavailable: "AI-сервис временно недоступен. Попробуйте повторить запрос чуть позже.",
  providerTimeout: "AI-сервис не ответил вовремя. Попробуйте повторить запрос.",
  providerRateLimit: "AI-сервис ограничил частоту запросов. Подождите немного и повторите.",
  inputTooLarge:
    "Текст встречи слишком большой для анализа. Сократите расшифровку и попробуйте снова.",
  internal: "Внутренняя ошибка сервера. Попробуйте повторить запрос позже.",
} as const;

/**
 * Преобразует внутренние ошибки в единый безопасный контракт API.
 * Наружу не попадают stack trace, сырой ответ провайдера, ключи и текст встречи.
 */
export function mapErrorToApiError(error: unknown): MappedApiError {
  if (error instanceof ApiError) {
    return {
      status: error.status,
      code: error.code,
      message: error.message,
      ...(error.headers ? { headers: error.headers } : {}),
    };
  }

  if (error instanceof LLMError) {
    switch (error.kind) {
      case "configuration":
      case "unavailable":
        return {
          status: 503,
          code: "PROVIDER_UNAVAILABLE",
          message: MESSAGES.providerUnavailable,
          ...(error.providerStatus !== undefined ? { providerStatus: error.providerStatus } : {}),
        };
      case "timeout":
        return {
          status: 504,
          code: "PROVIDER_TIMEOUT",
          message: MESSAGES.providerTimeout,
          ...(error.providerStatus !== undefined ? { providerStatus: error.providerStatus } : {}),
        };
      case "rate_limit":
        return {
          status: 429,
          code: "RATE_LIMITED",
          message: MESSAGES.providerRateLimit,
          ...(error.providerStatus !== undefined ? { providerStatus: error.providerStatus } : {}),
        };
      case "invalid_response":
        return {
          status: 502,
          code: "INVALID_AI_RESPONSE",
          message: MESSAGES.invalidAiResponse,
          ...(error.providerStatus !== undefined ? { providerStatus: error.providerStatus } : {}),
        };
      case "input_too_large":
        return {
          status: 413,
          code: "INPUT_TOO_LARGE",
          message: MESSAGES.inputTooLarge,
          ...(error.providerStatus !== undefined ? { providerStatus: error.providerStatus } : {}),
        };
    }
  }

  if (error instanceof AnalysisValidationError) {
    return {
      status: 502,
      code: "INVALID_AI_RESPONSE",
      message: MESSAGES.invalidAiResponse,
    };
  }

  return {
    status: 500,
    code: "INTERNAL_ERROR",
    message: MESSAGES.internal,
  };
}

export function createJsonResponse(
  body: unknown,
  status: number,
  requestId: string,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
      ...headers,
    },
  });
}

export function createApiErrorResponse(mapped: MappedApiError, requestId: string): Response {
  return createJsonResponse(
    {
      error: { code: mapped.code, message: mapped.message },
      requestId,
    },
    mapped.status,
    requestId,
    mapped.headers ?? {},
  );
}
