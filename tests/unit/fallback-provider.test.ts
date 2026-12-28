import { describe, expect, it, vi } from "vitest";

import { LLMError } from "@/lib/server/llm/errors";
import { createFallbackLLMProvider, isFallbackEligibleProviderError } from "@/lib/server/llm/fallback";
import type { LLMProvider, StructuredGenerationInput } from "@/lib/server/llm/provider";

const INPUT: StructuredGenerationInput = {
  schemaName: "meeting_analysis",
  jsonSchema: { type: "object" },
  systemPrompt: "system",
  userPrompt: "user",
  strict: true,
};

function provider(id: string, impl: LLMProvider["generateStructured"]): LLMProvider {
  return { id, model: `${id}-model`, generateStructured: vi.fn(impl) };
}

describe("isFallbackEligibleProviderError", () => {
  it("treats provider-side failures as fallback-eligible (broad)", () => {
    expect(isFallbackEligibleProviderError(new LLMError("rate_limit", { providerStatus: 429 }))).toBe(true);
    expect(isFallbackEligibleProviderError(new LLMError("unavailable", { providerStatus: 503 }))).toBe(true);
    expect(isFallbackEligibleProviderError(new LLMError("unavailable", { providerStatus: 500 }))).toBe(true);
    expect(isFallbackEligibleProviderError(new LLMError("timeout", { providerStatus: 504 }))).toBe(true);
    expect(isFallbackEligibleProviderError(new LLMError("unavailable", { providerStatus: 401 }))).toBe(true);
    expect(isFallbackEligibleProviderError(new LLMError("unavailable", { providerStatus: 404 }))).toBe(true);
    expect(isFallbackEligibleProviderError(new LLMError("invalid_response", { providerStatus: 400 }))).toBe(true);
    expect(isFallbackEligibleProviderError(new LLMError("timeout"))).toBe(true);
    expect(isFallbackEligibleProviderError(new LLMError("unavailable"))).toBe(true);
  });

  it("does not fallback on configuration or input_too_large", () => {
    expect(isFallbackEligibleProviderError(new LLMError("configuration"))).toBe(false);
    expect(isFallbackEligibleProviderError(new LLMError("input_too_large", { providerStatus: 413 }))).toBe(false);
  });
});

describe("createFallbackLLMProvider", () => {
  it("uses primary provider when it succeeds", async () => {
    const primary = provider("supertoken", async () => '{"ok":true}');
    const fallback = provider("dahl", async () => '{"fallback":true}');
    const llm = createFallbackLLMProvider({ primary, fallback, totalTimeoutMs: 1000 });

    await expect(llm.generateStructured(INPUT)).resolves.toBe('{"ok":true}');
    expect(primary.generateStructured).toHaveBeenCalledTimes(1);
    expect(fallback.generateStructured).not.toHaveBeenCalled();
  });

  it("falls back once on 429 and returns fallback result", async () => {
    const primary = provider("supertoken", async () => {
      throw new LLMError("rate_limit", { providerStatus: 429 });
    });
    const fallback = provider("dahl", async () => '{"ok":"fallback"}');
    const llm = createFallbackLLMProvider({ primary, fallback, totalTimeoutMs: 1000 });

    await expect(llm.generateStructured(INPUT)).resolves.toBe('{"ok":"fallback"}');
    expect(primary.generateStructured).toHaveBeenCalledTimes(1);
    expect(fallback.generateStructured).toHaveBeenCalledTimes(1);
  });

  it("falls back once on 503", async () => {
    const primary = provider("supertoken", async () => {
      throw new LLMError("unavailable", { providerStatus: 503 });
    });
    const fallback = provider("dahl", async () => '{"ok":true}');
    const llm = createFallbackLLMProvider({ primary, fallback, totalTimeoutMs: 1000 });

    await expect(llm.generateStructured(INPUT)).resolves.toBe('{"ok":true}');
    expect(fallback.generateStructured).toHaveBeenCalledTimes(1);
  });

  it("falls back on provider 401 (different provider/key may work)", async () => {
    const primary = provider("supertoken", async () => {
      throw new LLMError("unavailable", { providerStatus: 401 });
    });
    const fallback = provider("dahl", async () => '{"ok":true}');
    const llm = createFallbackLLMProvider({ primary, fallback, totalTimeoutMs: 1000 });

    await expect(llm.generateStructured(INPUT)).resolves.toBe('{"ok":true}');
    expect(fallback.generateStructured).toHaveBeenCalledTimes(1);
  });

  it("does not retry when fallback also fails (no cycles)", async () => {
    const primary = provider("supertoken", async () => {
      throw new LLMError("rate_limit", { providerStatus: 429 });
    });
    const fallback = provider("dahl", async () => {
      throw new LLMError("unavailable", { providerStatus: 503 });
    });
    const llm = createFallbackLLMProvider({ primary, fallback, totalTimeoutMs: 1000 });

    await expect(llm.generateStructured(INPUT)).rejects.toMatchObject({
      kind: "unavailable",
      providerStatus: 503,
    });
    expect(primary.generateStructured).toHaveBeenCalledTimes(1);
    expect(fallback.generateStructured).toHaveBeenCalledTimes(1);
  });

  it("enforces overall timeout across attempts", async () => {
    const primary = provider("supertoken", async (_input, options) => {
      return await new Promise<string>((_resolve, reject) => {
        options?.signal?.addEventListener(
          "abort",
          () => reject(new DOMException("aborted", "AbortError")),
          { once: true },
        );
      });
    });
    const fallback = provider("dahl", async () => '{"ok":true}');
    const llm = createFallbackLLMProvider({ primary, fallback, totalTimeoutMs: 20 });

    await expect(llm.generateStructured(INPUT)).rejects.toMatchObject({ kind: "timeout" });
    expect(fallback.generateStructured).not.toHaveBeenCalled();
  });

  it("propagates safe LLMError without leaking secret-like details", async () => {
    const primary = provider("supertoken", async () => {
      throw new LLMError("rate_limit", { providerStatus: 429 });
    });
    const fallback = provider("dahl", async () => {
      throw new LLMError("unavailable", { providerStatus: 503 });
    });
    const llm = createFallbackLLMProvider({ primary, fallback, totalTimeoutMs: 1000 });

    const err = await llm.generateStructured(INPUT).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LLMError);
    expect((err as Error).message).not.toContain("SUPERTOKEN_API_KEY");
    expect((err as Error).message).not.toContain("DAHL_API_KEY");
  });
});
