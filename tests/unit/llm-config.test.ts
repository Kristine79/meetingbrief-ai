import { describe, expect, it } from "vitest";

import { loadLLMConfig } from "@/lib/server/llm/config";
import { LLMError } from "@/lib/server/llm/errors";

const VALID_ENV = {
  LLM_PROVIDER: "groq",
  LLM_MODEL: "openai/gpt-oss-120b",
  LLM_BASE_URL: "https://api.groq.com/openai/v1",
  LLM_API_KEY: "test-key-value",
} as const;

function expectConfigurationError(env: Record<string, string | undefined>) {
  try {
    loadLLMConfig(env);
    throw new Error("Ожидалась ошибка конфигурации");
  } catch (error) {
    expect(error).toBeInstanceOf(LLMError);
    expect((error as LLMError).kind).toBe("configuration");
    // Сообщение не должно содержать значения переменных окружения.
    expect((error as LLMError).message).not.toContain("test-key-value");
    expect((error as LLMError).message).not.toContain("evil.example");
  }
}

describe("loadLLMConfig", () => {
  it("загружает корректную конфигурацию Groq с дефолтными лимитами", () => {
    expect(loadLLMConfig(VALID_ENV)).toEqual({
      provider: "groq",
      model: "openai/gpt-oss-120b",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: "test-key-value",
      timeoutMs: 30_000,
      maxOutputTokens: 4_096,
      reasoningEffort: "low",
    });
  });

  it("подставляет провайдера, модель и base URL по умолчанию", () => {
    const config = loadLLMConfig({ LLM_API_KEY: "test-key-value" });
    expect(config.provider).toBe("groq");
    expect(config.model).toBe("openai/gpt-oss-120b");
    expect(config.baseUrl).toBe("https://api.groq.com/openai/v1");
  });

  it("допускает завершающий слеш в base URL и пробелы вокруг значений", () => {
    const config = loadLLMConfig({
      ...VALID_ENV,
      LLM_BASE_URL: " https://api.groq.com/openai/v1/ ",
      LLM_API_KEY: "  test-key-value  ",
    });
    expect(config.baseUrl).toBe("https://api.groq.com/openai/v1");
    expect(config.apiKey).toBe("test-key-value");
  });

  it("читает числовые лимиты из env в допустимых границах", () => {
    const config = loadLLMConfig({
      ...VALID_ENV,
      LLM_TIMEOUT_MS: "1000",
      LLM_MAX_OUTPUT_TOKENS: "256",
    });
    expect(config.timeoutMs).toBe(1_000);
    expect(config.maxOutputTokens).toBe(256);
  });

  it.each([
    ["неизвестный провайдер", { ...VALID_ENV, LLM_PROVIDER: "evil" }],
    ["неизвестный провайдер с регистром", { ...VALID_ENV, LLM_PROVIDER: "Groq" }],
    ["модель не из allowlist", { ...VALID_ENV, LLM_MODEL: "llama-3.1-8b-instant" }],
    ["чужой base URL", { ...VALID_ENV, LLM_BASE_URL: "https://evil.example/v1" }],
    ["base URL с путём", { ...VALID_ENV, LLM_BASE_URL: "https://api.groq.com/openai/v1/../v2" }],
    ["http вместо https", { ...VALID_ENV, LLM_BASE_URL: "http://api.groq.com/openai/v1" }],
    ["пустой API-ключ", { ...VALID_ENV, LLM_API_KEY: "" }],
    ["отсутствующий API-ключ", { LLM_PROVIDER: "groq" }],
    ["пробельный API-ключ", { ...VALID_ENV, LLM_API_KEY: "   " }],
  ])("отклоняет конфигурацию: %s", (_name, env) => {
    expectConfigurationError(env);
  });

  it.each([
    { LLM_TIMEOUT_MS: "abc" },
    { LLM_TIMEOUT_MS: "999" },
    { LLM_TIMEOUT_MS: "120001" },
    { LLM_TIMEOUT_MS: "30000.5" },
    { LLM_MAX_OUTPUT_TOKENS: "10" },
    { LLM_MAX_OUTPUT_TOKENS: "16385" },
    { LLM_MAX_OUTPUT_TOKENS: "-1" },
  ])("отклоняет некорректные числовые лимиты: %j", (override) => {
    expectConfigurationError({ ...VALID_ENV, ...override });
  });

  it("не мутирует переданный объект env", () => {
    const env = { ...VALID_ENV };
    loadLLMConfig(env);
    expect(env).toEqual(VALID_ENV);
  });
});
