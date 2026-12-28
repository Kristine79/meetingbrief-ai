import { LLMError } from "./errors";
import type { GenerateOptions, LLMProvider, StructuredGenerationInput } from "./provider";

export function isFallbackEligibleProviderError(error: unknown): boolean {
  if (!(error instanceof LLMError)) return false;
  // Never mask configuration errors.
  if (error.kind === "configuration") return false;
  // Broaden fallback: Gemini and Groq have different request/response shapes,
  // so provider-specific 4xx (schema/auth/model) may be recoverable by fallback.
  const status = error.providerStatus;
  if (typeof status === "number") {
    if (status === 413) return false; // input too large for any provider
    return status >= 400;
  }
  return (
    error.kind === "timeout" ||
    error.kind === "unavailable" ||
    error.kind === "rate_limit" ||
    error.kind === "invalid_response"
  );
}

interface FallbackProviderOptions {
  primary: LLMProvider;
  fallback: LLMProvider;
  /** Общий лимит на обе попытки (мс). */
  totalTimeoutMs: number;
}

/**
 * Пробует primary, затем один раз fallback только при временной недоступности (429/503).
 * Не делает циклов и не повторяет fallback.
 */
export function createFallbackLLMProvider(options: FallbackProviderOptions): LLMProvider {
  const { primary, fallback, totalTimeoutMs } = options;

  return {
    id: primary.id,
    model: primary.model,

    async generateStructured(
      input: StructuredGenerationInput,
      callOptions: GenerateOptions = {},
    ): Promise<string> {
      const startedAt = Date.now();
      const externalSignal = callOptions.signal;
      if (externalSignal?.aborted) {
        throw new LLMError("unavailable");
      }

      const controller = new AbortController();
      let timedOut = false;
      const onExternalAbort = () => controller.abort();
      if (externalSignal) {
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, totalTimeoutMs);

      const remainingMs = () => totalTimeoutMs - (Date.now() - startedAt);

      try {
        try {
          return await primary.generateStructured(input, { signal: controller.signal });
        } catch (error) {
          if (timedOut) throw new LLMError("timeout", { cause: error });
          if (externalSignal?.aborted) throw new LLMError("unavailable", { cause: error });
          if (!isFallbackEligibleProviderError(error)) throw error;
          if (remainingMs() <= 0) {
            throw new LLMError("timeout", { cause: error });
          }
          // Одна резервная попытка. Ошибка fallback возвращается как есть.
          return await fallback.generateStructured(input, { signal: controller.signal });
        }
      } catch (error) {
        if (timedOut && !(error instanceof LLMError && error.kind === "timeout")) {
          throw new LLMError("timeout", { cause: error });
        }
        if (timedOut && error instanceof LLMError && error.kind !== "timeout") {
          throw new LLMError("timeout", { cause: error });
        }
        throw error;
      } finally {
        clearTimeout(timer);
        externalSignal?.removeEventListener("abort", onExternalAbort);
      }
    },
  };
}
