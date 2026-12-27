import { describe, expect, it } from "vitest";

import { AnalysisValidationError } from "@/lib/server/analysis/errors";
import {
  ApiError,
  createApiErrorResponse,
  createJsonResponse,
  mapErrorToApiError,
} from "@/lib/server/http/api-errors";
import { LLMError } from "@/lib/server/llm/errors";

describe("mapErrorToApiError", () => {
  it.each([
    ["configuration", 503, "PROVIDER_UNAVAILABLE"],
    ["unavailable", 503, "PROVIDER_UNAVAILABLE"],
    ["timeout", 504, "PROVIDER_TIMEOUT"],
    ["rate_limit", 429, "RATE_LIMITED"],
    ["invalid_response", 502, "INVALID_AI_RESPONSE"],
    ["input_too_large", 413, "INPUT_TOO_LARGE"],
  ] as const)("LLMError(%s) → HTTP %i %s", (kind, status, code) => {
    const mapped = mapErrorToApiError(new LLMError(kind, { providerStatus: 429 }));
    expect(mapped.status).toBe(status);
    expect(mapped.code).toBe(code);
    expect(mapped.message.length).toBeGreaterThan(10);
    expect(mapped.message).not.toContain("LLM provider error");
  });

  it("AnalysisValidationError → 502 INVALID_AI_RESPONSE", () => {
    const mapped = mapErrorToApiError(new AnalysisValidationError("evidence_not_found"));
    expect(mapped.status).toBe(502);
    expect(mapped.code).toBe("INVALID_AI_RESPONSE");
    expect(mapped.message).not.toContain("evidence");
  });

  it("ApiError сохраняет статус, код, сообщение и заголовки", () => {
    const mapped = mapErrorToApiError(
      new ApiError(429, "RATE_LIMITED", "Слишком много запросов.", { "Retry-After": "12" }),
    );
    expect(mapped).toEqual({
      status: 429,
      code: "RATE_LIMITED",
      message: "Слишком много запросов.",
      headers: { "Retry-After": "12" },
    });
  });

  it("неизвестная ошибка превращается в безопасный 500 INTERNAL_ERROR", () => {
    const mapped = mapErrorToApiError(new Error("boom: sk-secret-key at /app/src/secret.ts:42"));
    expect(mapped.status).toBe(500);
    expect(mapped.code).toBe("INTERNAL_ERROR");
    expect(mapped.message).not.toContain("boom");
    expect(mapped.message).not.toContain("sk-secret-key");
    expect(mapped.message).not.toContain("secret.ts");
  });

  it("неизвестные примитивы и null тоже не ломают маппинг", () => {
    expect(mapErrorToApiError("строка с секретом").code).toBe("INTERNAL_ERROR");
    expect(mapErrorToApiError(null).status).toBe(500);
  });
});

describe("фабрики ответов", () => {
  it("createJsonResponse выставляет JSON, no-store и X-Request-Id", async () => {
    const response = createJsonResponse({ ok: true }, 200, "req-123");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("req-123");
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("createApiErrorResponse формирует контракт { error: { code, message }, requestId }", async () => {
    const mapped = mapErrorToApiError(new LLMError("rate_limit"));
    const response = createApiErrorResponse(mapped, "req-456");

    expect(response.status).toBe(429);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-request-id")).toBe("req-456");

    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["error", "requestId"]);
    expect(Object.keys(body.error as object).sort()).toEqual(["code", "message"]);
    expect(body.requestId).toBe("req-456");
    expect((body.error as { code: string }).code).toBe("RATE_LIMITED");
  });
});
