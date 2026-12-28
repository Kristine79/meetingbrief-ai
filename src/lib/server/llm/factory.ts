import { loadLLMRuntimeConfig, type EnvRecord, type LLMConfig } from "./config";
import { createFallbackLLMProvider } from "./fallback";
import { createGeminiProvider } from "./gemini";
import { createOpenAICompatibleProvider } from "./openai-compatible";
import type { LLMProvider } from "./provider";
import { createTestMockProvider, isMockLLMEnabled } from "./test-mock-provider";

let cachedProvider: LLMProvider | null = null;
let testOverride: LLMProvider | null = null;
let mockWarningLogged = false;

function createProviderFromConfig(config: LLMConfig): LLMProvider {
  if (config.provider === "gemini") return createGeminiProvider(config);
  return createOpenAICompatibleProvider(config);
}

/**
 * Чистая фабрика для unit/integration тестов: по env выбирает mock
 * (только development/test) или реальный провайдер.
 */
export function createLLMProviderFromEnv(env: EnvRecord): LLMProvider {
  if (isMockLLMEnabled(env)) return createTestMockProvider();
  const runtime = loadLLMRuntimeConfig(env);
  const primary = createProviderFromConfig(runtime.primary);
  if (!runtime.fallback) return primary;
  const fallback = createProviderFromConfig(runtime.fallback);
  return createFallbackLLMProvider({
    primary,
    fallback,
    totalTimeoutMs: runtime.primary.timeoutMs,
  });
}

export function getFallbackProviderFromEnv(env: EnvRecord = process.env): LLMProvider | null {
  if (isMockLLMEnabled(env)) return null;
  const runtime = loadLLMRuntimeConfig(env);
  if (!runtime.fallback) return null;
  return createProviderFromConfig(runtime.fallback);
}

/** Ленивый singleton на процесс/инстанс serverless-функции. */
export function getLLMProvider(): LLMProvider {
  if (process.env.NODE_ENV === "test" && testOverride) {
    return testOverride;
  }

  if (!cachedProvider) {
    if (isMockLLMEnabled(process.env) && !mockWarningLogged) {
      mockWarningLogged = true;
      console.warn(
        "[MeetingBrief] ENABLE_MOCK_LLM=true: включён тестовый mock-провайдер (не production).",
      );
    }
    cachedProvider = createLLMProviderFromEnv(process.env);
  }

  return cachedProvider;
}

/**
 * Инъекция fake-провайдера в интеграционных тестах.
 * В production/test-сборке вне NODE_ENV=test вызов невозможен.
 */
export function setLLMProviderForTests(provider: LLMProvider | null): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("setLLMProviderForTests доступен только при NODE_ENV=test");
  }
  testOverride = provider;
  cachedProvider = null;
}
