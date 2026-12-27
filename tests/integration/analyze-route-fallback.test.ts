/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it, vi } from "vitest";

import { handleAnalyzeRequest } from "@/lib/server/http/analyze-handler";
import { createFallbackLLMProvider } from "@/lib/server/llm/fallback";
import { LLMError } from "@/lib/server/llm/errors";
import type { LLMProvider } from "@/lib/server/llm/provider";

const TRANSCRIPT = "Встреча: Анна и Борис.\nАнна подготовит отчёт, Борис проверит данные.";
const ENV = {
  NODE_ENV: "test",
  RATE_LIMIT_MAX_REQUESTS: "10",
  RATE_LIMIT_WINDOW_MS: "60000",
  LLM_FALLBACK_PROVIDER: "dahl",
};

function makeRequest(body: unknown): Request {
  return new Request("http://localhost:3000/api/analyze", {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost:3000" },
    body: JSON.stringify(body),
  });
}

function provider(id: string, impl: LLMProvider["generateStructured"]): LLMProvider {
  return { id, model: `${id}-model`, generateStructured: vi.fn(impl) };
}

const VALID_JSON = JSON.stringify({
  summary: "Команда согласовала подготовку отчёта и проверку данных.",
  tasks: [
    {
      title: "Подготовить отчёт",
      assignee: "Анна",
      assigneeEvidence: "Анна подготовит отчёт",
      deadline: null,
      deadlineEvidence: null,
      evidence: "Анна подготовит отчёт",
    },
  ],
});

describe("analyze handler fallback/budget (offline)", () => {
  it("primary unavailable(503) -> fallback succeeds", async () => {
    const primary = provider("supertoken", async () => { throw new LLMError("unavailable", { providerStatus: 503 }); });
    const fallback = provider("dahl", async () => VALID_JSON);
    const llm = createFallbackLLMProvider({ primary, fallback, totalTimeoutMs: 5000 });
    const res = await handleAnalyzeRequest(makeRequest({ transcript: TRANSCRIPT }), { env: ENV, getProvider: () => llm });
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.tasks[0].title).toBe("Подготовить отчёт");
    expect(primary.generateStructured).toHaveBeenCalledTimes(1);
    expect(fallback.generateStructured).toHaveBeenCalledTimes(1);
  });

  it("both providers unavailable -> safe 503 error", async () => {
    const primary = provider("supertoken", async () => { throw new LLMError("rate_limit", { providerStatus: 429 }); });
    const fallback = provider("dahl", async () => { throw new LLMError("unavailable", { providerStatus: 503 }); });
    const llm = createFallbackLLMProvider({ primary, fallback, totalTimeoutMs: 5000 });
    const res = await handleAnalyzeRequest(makeRequest({ transcript: TRANSCRIPT }), { env: ENV, getProvider: () => llm });
    expect(res.status).toBe(503);
    const body = await res.json() as any;
    expect(body.error.code).toBe("PROVIDER_UNAVAILABLE");
    expect(JSON.stringify(body)).not.toContain("SUPERTOKEN_API_KEY");
    expect(JSON.stringify(body)).not.toContain("dahl-key");
  });

  it("invalid AI response is rejected (no secret leak)", async () => {
    const llm = provider("supertoken", async () => "not json");
    const res = await handleAnalyzeRequest(makeRequest({ transcript: TRANSCRIPT }), { env: { ...ENV, SUPERTOKEN_API_KEY: "SECRET" }, getProvider: () => llm });
    expect(res.status).toBe(502);
    const body = await res.json() as any;
    expect(body.error.code).toBe("INVALID_AI_RESPONSE");
    expect(JSON.stringify(body)).not.toContain("SECRET");
  });

  it("budget exhausted returns 429 and does not call provider", async () => {
    const llm = provider("supertoken", async () => VALID_JSON);
    const budgetGuard = {
      checkAndReserve: vi.fn(async () => ({ allowed: false, reason: "rate_limit_global_day" as const, retryAfterSeconds: 60, limit: 1, remaining: 0 })),
    };
    const res = await handleAnalyzeRequest(makeRequest({ transcript: TRANSCRIPT }), { env: ENV, getProvider: () => llm, budgetGuard });
    expect(res.status).toBe(429);
    expect(llm.generateStructured).not.toHaveBeenCalled();
  });
});
