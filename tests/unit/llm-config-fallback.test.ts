import { describe, expect, it } from "vitest";

import { loadLLMRuntimeConfig } from "@/lib/server/llm/config";
import { LLMError } from "@/lib/server/llm/errors";

describe("loadLLMRuntimeConfig", () => {
  it("loads supertoken as primary with provider-specific key", () => {
    const cfg = loadLLMRuntimeConfig({
      LLM_PROVIDER: "supertoken",
      LLM_MODEL: "supertoken/DeepSeek-V4-Flash-0731",
      LLM_BASE_URL: "https://std.ai.id/v1",
      SUPERTOKEN_API_KEY: "st-key",
      LLM_TIMEOUT_MS: "30000",
      LLM_MAX_OUTPUT_TOKENS: "2048",
    });
    expect(cfg.primary.provider).toBe("supertoken");
    expect(cfg.primary.model).toBe("supertoken/DeepSeek-V4-Flash-0731");
    expect(cfg.primary.baseUrl).toBe("https://std.ai.id/v1");
    expect(cfg.primary.apiKey).toBe("st-key");
    expect(cfg.fallback).toBeNull();
  });

  it("loads dahl with DAHL_API_KEY", () => {
    const cfg = loadLLMRuntimeConfig({
      LLM_PROVIDER: "dahl",
      LLM_MODEL: "deepseek-ai/DeepSeek-V4-Flash-0731",
      LLM_BASE_URL: "https://inference.dahl.global/v1",
      DAHL_API_KEY: "dahl-key",
    });
    expect(cfg.primary.provider).toBe("dahl");
    expect(cfg.primary.apiKey).toBe("dahl-key");
  });

  it("configures supertoken primary + dahl fallback", () => {
    const cfg = loadLLMRuntimeConfig({
      LLM_PROVIDER: "supertoken",
      LLM_MODEL: "supertoken/DeepSeek-V4-Flash-0731",
      LLM_BASE_URL: "https://std.ai.id/v1",
      SUPERTOKEN_API_KEY: "st-key",
      DAHL_API_KEY: "dahl-key",
      LLM_FALLBACK_PROVIDER: "dahl",
    });
    expect(cfg.primary.provider).toBe("supertoken");
    expect(cfg.fallback?.provider).toBe("dahl");
    expect(cfg.fallback?.model).toBe("deepseek-ai/DeepSeek-V4-Flash-0731");
    expect(cfg.fallback?.apiKey).toBe("dahl-key");
  });

  it("rejects same provider as fallback", () => {
    expect(() =>
      loadLLMRuntimeConfig({
        LLM_PROVIDER: "supertoken",
        SUPERTOKEN_API_KEY: "st-key",
        LLM_FALLBACK_PROVIDER: "supertoken",
      }),
    ).toThrow(LLMError);
  });

  it("rejects fallback without key", () => {
    expect(() =>
      loadLLMRuntimeConfig({
        LLM_PROVIDER: "supertoken",
        SUPERTOKEN_API_KEY: "st-key",
        LLM_FALLBACK_PROVIDER: "dahl",
      }),
    ).toThrow(LLMError);
  });
});
