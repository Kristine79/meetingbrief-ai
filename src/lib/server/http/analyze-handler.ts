import { randomUUID } from "node:crypto";

import { analyzeMeeting } from "@/lib/server/analysis/analyze-meeting";
import { AnalysisValidationError } from "@/lib/server/analysis/errors";
import { getMaxTranscriptLength } from "@/lib/server/config";
import { getFallbackProviderFromEnv, getLLMProvider } from "@/lib/server/llm/factory";
import type { LLMProvider } from "@/lib/server/llm/provider";
import { MAX_REQUEST_BYTES } from "@/lib/shared/constants";
import { analyzeRequestSchema, type ApiErrorCode } from "@/lib/shared/schemas";
import { validateTranscript } from "@/lib/shared/transcript";

import {
  ApiError,
  createApiErrorResponse,
  createJsonResponse,
  mapErrorToApiError,
} from "./api-errors";
import { logAnalysisEvent, type AnalysisLogEntry } from "./logger";
import { isRequestOriginAllowed } from "./origin";
import {
  createRateLimiterFromEnv,
  getClientRateLimitKey,
  type InMemoryRateLimiter,
} from "./rate-limit";
import {
  createBudgetGuard,
  estimateReservedTokens,
  getClientBudgetKey,
  type BudgetGuard,
} from "./budget-guard";
import { InvalidUtf8Error, PayloadTooLargeError, readRequestTextWithLimit } from "./read-body";

export interface AnalyzeHandlerDeps {
  env?: Readonly<Record<string, string | undefined>>;
  getProvider?: () => LLMProvider;
  rateLimiter?: InMemoryRateLimiter;
  budgetGuard?: BudgetGuard;
  log?: (entry: AnalysisLogEntry) => void;
  now?: () => number;
  createRequestId?: () => string;
}

const MESSAGES = {
  methodNotAllowed: "Метод не поддерживается. Используйте POST.",
  forbiddenOrigin: "Запрос отклонён: источник запроса не разрешён.",
  rateLimited: "Слишком много запросов. Подождите немного и повторите.",
  aiDisabled: "AI-анализ временно отключён. Попробуйте позже.",
  backendUnavailable: "Сервис временно недоступен. Попробуйте повторить запрос позже.",
  circuitOpen: "Сервис временно перегружен. Попробуйте повторить запрос позже.",
  unsupportedMediaType: "Поддерживается только Content-Type: application/json.",
  invalidUtf8: "Тело запроса должно быть корректным JSON в кодировке UTF-8.",
  invalidJson: "Тело запроса должно быть корректным JSON.",
  invalidRequestShape: 'Ожидается JSON вида { "transcript": "текст встречи" }.',
  inputTooLarge:
    "Текст встречи слишком большой для анализа. Сократите расшифровку и попробуйте снова.",
} as const;

let defaultRateLimiter: InMemoryRateLimiter | null = null;
let defaultBudgetGuard: BudgetGuard | null = null;

function getDefaultRateLimiter(
  env: Readonly<Record<string, string | undefined>>,
): InMemoryRateLimiter {
  if (!defaultRateLimiter) {
    defaultRateLimiter = createRateLimiterFromEnv(env);
  }
  return defaultRateLimiter;
}

function getDefaultBudgetGuard(env: Readonly<Record<string, string | undefined>>): BudgetGuard {
  if (!defaultBudgetGuard) {
    defaultBudgetGuard = createBudgetGuard(env);
  }
  return defaultBudgetGuard;
}

function isJsonContentType(value: string | null): boolean {
  if (!value) return false;
  const mediaType = value.split(";")[0]?.trim().toLowerCase();
  return mediaType === "application/json";
}

export async function handleAnalyzeRequest(
  request: Request,
  deps: AnalyzeHandlerDeps = {},
): Promise<Response> {
  const env = deps.env ?? process.env;
  const now = deps.now ?? Date.now;
  const log = deps.log ?? logAnalysisEvent;
  const startedAt = now();
  const requestId = (deps.createRequestId ?? randomUUID)();

  let status = 500;
  let errorCode: ApiErrorCode | null = null;
  let providerId: string | null = null;
  let model: string | null = null;
  let releaseBudget:
    ((outcome: "success" | "error" | "timeout" | "rate_limit") => Promise<void>) | null = null;

  try {
    if (request.method !== "POST") {
      throw new ApiError(405, "METHOD_NOT_ALLOWED", MESSAGES.methodNotAllowed, { Allow: "POST" });
    }

    if (!isRequestOriginAllowed(request, env.ALLOWED_ORIGINS)) {
      throw new ApiError(403, "FORBIDDEN_ORIGIN", MESSAGES.forbiddenOrigin);
    }

    if (!isJsonContentType(request.headers.get("content-type"))) {
      throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", MESSAGES.unsupportedMediaType);
    }

    let rawBody: string;
    try {
      rawBody = await readRequestTextWithLimit(request, MAX_REQUEST_BYTES);
    } catch (error) {
      if (error instanceof PayloadTooLargeError) {
        throw new ApiError(413, "INPUT_TOO_LARGE", MESSAGES.inputTooLarge);
      }
      if (error instanceof InvalidUtf8Error) {
        throw new ApiError(400, "INVALID_INPUT", MESSAGES.invalidUtf8);
      }
      throw error;
    }

    let parsedBody: unknown;
    try {
      parsedBody = JSON.parse(rawBody) as unknown;
    } catch {
      throw new ApiError(400, "INVALID_INPUT", MESSAGES.invalidJson);
    }

    const parsedRequest = analyzeRequestSchema.safeParse(parsedBody);
    if (!parsedRequest.success) {
      throw new ApiError(400, "INVALID_INPUT", MESSAGES.invalidRequestShape);
    }

    const maxTranscriptLength = getMaxTranscriptLength(env);
    const transcriptValidation = validateTranscript(
      parsedRequest.data.transcript,
      maxTranscriptLength,
    );
    if (!transcriptValidation.ok) {
      if (transcriptValidation.reason === "too_long") {
        throw new ApiError(413, "INPUT_TOO_LARGE", transcriptValidation.message);
      }
      throw new ApiError(400, "INVALID_INPUT", transcriptValidation.message);
    }

    // Budget/rate guard after validation so token reservation can account for transcript size.
    if (
      deps.budgetGuard ||
      (!deps.rateLimiter &&
        (env.RATE_LIMIT_BACKEND ||
          env.UPSTASH_REDIS_REST_URL ||
          env.NODE_ENV === "production" ||
          env.AI_REQUESTS_ENABLED === "false"))
    ) {
      const budgetGuard = deps.budgetGuard ?? getDefaultBudgetGuard(env);
      const baseEstimatedTokens = estimateReservedTokens(transcriptValidation.value, env);
      const fallbackConfigured = !!env.LLM_FALLBACK_PROVIDER?.trim();
      const estimatedTokens = fallbackConfigured ? baseEstimatedTokens * 2 : baseEstimatedTokens;
      const decision = await budgetGuard.checkAndReserve({
        clientKey: getClientBudgetKey(request, env),
        now: now(),
        estimatedTokens,
      });
      if (!decision.allowed) {
        const reason = decision.reason;
        if (reason === "disabled")
          throw new ApiError(503, "PROVIDER_UNAVAILABLE", MESSAGES.aiDisabled);
        if (reason === "invalid_config")
          throw new ApiError(503, "PROVIDER_UNAVAILABLE", MESSAGES.backendUnavailable, {
            "Retry-After": String(decision.retryAfterSeconds ?? 30),
          });
        if (reason === "backend_unavailable")
          throw new ApiError(503, "PROVIDER_UNAVAILABLE", MESSAGES.backendUnavailable, {
            "Retry-After": String(decision.retryAfterSeconds ?? 30),
          });
        if (reason === "circuit_open")
          throw new ApiError(503, "PROVIDER_UNAVAILABLE", MESSAGES.circuitOpen, {
            "Retry-After": String(decision.retryAfterSeconds ?? 30),
          });
        throw new ApiError(429, "RATE_LIMITED", MESSAGES.rateLimited, {
          "Retry-After": String(decision.retryAfterSeconds ?? 30),
          ...(decision.limit !== undefined ? { "X-RateLimit-Limit": String(decision.limit) } : {}),
          "X-RateLimit-Remaining": String(decision.remaining ?? 0),
        });
      }
      releaseBudget = decision.reservation?.release ?? null;
    } else {
      const rateLimiter = deps.rateLimiter ?? getDefaultRateLimiter(env);
      const rateLimit = rateLimiter.check(getClientRateLimitKey(request, env), now());
      if (!rateLimit.allowed) {
        throw new ApiError(429, "RATE_LIMITED", MESSAGES.rateLimited, {
          "Retry-After": String(rateLimit.retryAfterSeconds),
          "X-RateLimit-Limit": String(rateLimit.limit),
          "X-RateLimit-Remaining": "0",
        });
      }
    }

    const provider = (deps.getProvider ?? getLLMProvider)();
    providerId = provider.id;
    model = provider.model;

    let analysis;
    try {
      analysis = await analyzeMeeting({
        transcript: transcriptValidation.value,
        provider,
        signal: request.signal,
      });
    } catch (error) {
      // Fallback on semantic validation failures (e.g. evidence mismatch) when a
      // separate fallback provider is configured.
      if (error instanceof AnalysisValidationError && !deps.getProvider) {
        const fallbackProvider = getFallbackProviderFromEnv(env);
        if (fallbackProvider) {
          providerId = fallbackProvider.id;
          model = fallbackProvider.model;
          analysis = await analyzeMeeting({
            transcript: transcriptValidation.value,
            provider: fallbackProvider,
            signal: request.signal,
          });
        } else {
          throw error;
        }
      } else {
        throw error;
      }
    }

    status = 200;
    if (releaseBudget) await releaseBudget("success");
    return createJsonResponse(analysis, 200, requestId);
  } catch (error) {
    const mapped = mapErrorToApiError(error);
    status = mapped.status;
    errorCode = mapped.code;
    if (releaseBudget) {
      const outcome =
        mapped.code === "RATE_LIMITED"
          ? "rate_limit"
          : mapped.code === "PROVIDER_TIMEOUT"
            ? "timeout"
            : "error";
      await releaseBudget(outcome);
    }
    return createApiErrorResponse(mapped, requestId);
  } finally {
    log({
      requestId,
      status,
      durationMs: now() - startedAt,
      errorCode,
      provider: providerId,
      model,
    });
  }
}
